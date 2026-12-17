import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMotionPresets } from '../../motion/useMotionPresets.js';
import {
  Check,
  CreditCard,
  QrCode,
  Building,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { RoomUnavailablePanel } from '../../components/booking/RoomUnavailablePanel.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { formatCurrency } from '../../util/currency.js';
import { useBookingQuote, useCreateBooking } from '../../hooks/useBooking.js';
import { useRoomDetail } from '../../hooks/useCatalog.js';
import {
  BOOKING_BALANCE_EPSILON,
  DEFAULT_RESORT_CHECK_OUT_TIME,
  buildSpecialRequests,
  catalogRoomTypeName,
  formatRoomTypeAndNumber,
  mapCustomerBookingPayload,
  quoteLineRoomTypeName,
  resolveDisplayRoomType,
  stayDateTime,
} from '../../util/mapBooking.js';
import { resolveSafeInternalPath } from '../../util/safeRedirect.js';
import { createClientRequestId } from '../../util/clientRequestId.js';
import { formatRooms } from '../../util/formatters.js';
import {
  buildBookingReturnPath,
  buildBookingPath,
  parseBookingQuery,
  validateBookingStay,
} from '../../util/bookingSelection.js';
import {
  normalizeRoomIds,
  reconcileRoomSelections,
  roomIdsFromSortKey,
  roomIdsSortKey,
} from '../../util/roomIds.js';
import {
  buildRoomsAddPath,
  buildRoomsChangePath,
  clearBookingWizardStep,
  clearReplacingRoomId,
  getBookingWizardStep,
  setBookingWizardStep,
  setReplacingRoomId,
} from '../../util/bookingRoomWorkflow.js';
import { MultiRoomCart } from '../../components/booking/MultiRoomCart.jsx';
import { BookingSummaryDrawer } from '../../components/booking/BookingSummaryDrawer.jsx';
import { CancelRoomConfirmDialog } from '../../components/booking/CancelRoomConfirmDialog.jsx';
import { BOOKING_AUTH_GATE } from '../../util/customerAuthOptions.js';
import { abandonPendingCheckoutBooking } from '../../services/api/bookingApi.js';
import {
  clearPendingCheckoutBookingId,
  getPendingCheckoutBookingId,
  setPendingCheckoutBookingId,
} from '../../util/checkoutSession.js';
import {
  releaseServerPendingCheckoutsExcept,
  syncPendingCheckoutForSelection,
} from '../../util/checkoutHoldSync.js';
import {
  addDaysToIso,
  nightsBetweenLocalIso,
  shiftStayForCheckIn,
  todayLocalIso,
} from '../../util/dateUtils.js';
import { SITE_PAGE_TOP_STYLE } from '../../util/layoutMetrics.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import ROUTES from '../../config/routes.js';
import { Spinner } from '../../components/common/Spinner.jsx';

export const BookingPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const {
    bookingDraft,
    updateBookingDraft,
    removeRoomFromStay,
    clearAllRoomsFromStay,
    clearBookingDraft,
    registerBooking,
    user,
    currency,
    addToast,
    t,
    language,
    localize,
    ensureCustomerAuthenticated,
    validateCustomerCoupon,
  } = useApp();

  const bookingStepOfLabel = useCallback(
    (current, total = 3) =>
      t('booking.stepOf', 'Step {current} of {total}', { current, total }),
    [t]
  );

  useDocumentMeta({
    title: t('booking.selection', 'Your Selection'),
    description: t(
      'booking.authGateDesc',
      'Sign in or create a resident account to reserve rooms and complete your booking securely.'
    ),
    canonicalPath: `${ROUTES.booking}${location.search}`,
    noindex: true,
  });

  const initialStep = useMemo(() => {
    const urlStep = Number(searchParams.get('step'));
    if (urlStep >= 1 && urlStep <= 4) return urlStep;
    const sessionStep = getBookingWizardStep();
    if (sessionStep >= 1 && sessionStep <= 4) return sessionStep;
    return 1;
  }, [searchParams]);

  const [step, setStep] = useState(initialStep);

  useEffect(() => {
    setBookingWizardStep(step);
  }, [step]);
  const { reduced, transition, duration } = useMotionPresets();
  const stepMotion = {
    initial: { opacity: 0, x: reduced ? 0 : 12 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: reduced ? 0 : -12 },
  };

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [arrivalTime, setArrivalTime] = useState('14:00');

  const [paymentMethod, setPaymentMethod] = useState('khqr');
  const [roomToRemove, setRoomToRemove] = useState(null);
  const [clearAllConfirmOpen, setClearAllConfirmOpen] = useState(false);

  const roomIdsKey = roomIdsSortKey(bookingDraft);

  const selectedRoomIds = useMemo(
    () => roomIdsFromSortKey(roomIdsKey),
    [roomIdsKey]
  );

  const roomSelections = useMemo(() => {
    const ids = selectedRoomIds;
    if (!ids.length) return [];
    const existing = Array.isArray(bookingDraft.roomSelections)
      ? bookingDraft.roomSelections
      : [];
    const byId = new Map(
      existing
        .map((row) => {
          const id = Number(row?.id);
          return id > 0 ? [id, row] : null;
        })
        .filter(Boolean)
    );
    return ids.map(
      (id) => byId.get(id) || { id, name: '', image: '', resortName: '', type: '' }
    );
  }, [selectedRoomIds, bookingDraft.roomSelections]);

  const selectionByRoomId = useMemo(() => {
    return new Map(roomSelections.map((row) => [Number(row.id), row]));
  }, [roomSelections]);

  const { room: currentRoom } = useRoomDetail(selectedRoomIds[0] ?? bookingDraft.roomId);

  useEffect(() => {
    if (currentRoom) {
      const updates = {};
      if (!bookingDraft.branchId && currentRoom.branchId) {
        updates.branchId = currentRoom.branchId;
      }
      if (!bookingDraft.branchName && currentRoom.resortName) {
        updates.branchName = currentRoom.resortName;
      }
      if (!bookingDraft.roomTypeId && currentRoom.roomTypeId) {
        updates.roomTypeId = currentRoom.roomTypeId;
      }
      if (!bookingDraft.roomName && currentRoom.name) {
        updates.roomName = currentRoom.name;
      }
      if (!bookingDraft.resortName && currentRoom.resortName) {
        updates.resortName = currentRoom.resortName;
      }
      if (!bookingDraft.roomImage && currentRoom.featuredImage) {
        updates.roomImage = currentRoom.featuredImage;
      }
      if (Object.keys(updates).length > 0) {
        updateBookingDraft(updates);
      }
    }
  }, [currentRoom, bookingDraft.branchId, bookingDraft.roomName, bookingDraft.resortName, bookingDraft.roomImage, updateBookingDraft]);

  useEffect(() => {
    const ids = roomIdsFromSortKey(roomIdsKey);
    if (!ids.length) return;
    const existing = Array.isArray(bookingDraft.roomSelections)
      ? bookingDraft.roomSelections
      : [];
    const byId = new Map(
      existing
        .map((row) => {
          const id = Number(row?.id);
          return id > 0 ? [id, row] : null;
        })
        .filter(Boolean)
    );
    const needsStructureSync =
      ids.length !== existing.length || ids.some((id) => !byId.has(id));
    const currentId = currentRoom ? Number(currentRoom.id) : null;
    const currentRow = currentId ? byId.get(currentId) : null;
    const needsCurrentRoomMeta =
      currentId != null &&
      ids.includes(currentId) &&
      (!currentRow?.name || !currentRow?.type);

    if (!needsStructureSync && !needsCurrentRoomMeta) return;

    let nextSelections = reconcileRoomSelections({
      roomIds: ids,
      roomSelections: existing,
    }).roomSelections;

    if (currentRoom && currentId != null && ids.includes(currentId)) {
      nextSelections = nextSelections.map((row) =>
        Number(row.id) === currentId
          ? {
              id: currentRoom.id,
              name: currentRoom.name,
              image: currentRoom.featuredImage,
              resortName: currentRoom.resortName,
              type: row.type || catalogRoomTypeName(currentRoom),
            }
          : row
      );
    }

    updateBookingDraft({ roomSelections: nextSelections });
  }, [currentRoom, roomIdsKey, bookingDraft.roomSelections, updateBookingDraft]);

  const quoteBranchId = bookingDraft.branchId || currentRoom?.branchId;

  const {
    quote,
    loading: quoteLoading,
    error: quoteError,
    roomAvailability,
    refetch: refetchQuote,
    fetchQuoteNow,
  } = useBookingQuote({
    roomIdsKey,
    branchId: quoteBranchId,
    checkIn: bookingDraft.checkIn,
    checkOut: bookingDraft.checkOut,
    adults: bookingDraft.adults,
    children: bookingDraft.children,
    couponCode: bookingDraft.couponCode,
    arrivalTime,
  });

  const activeBranchId = quoteBranchId || quote?.branchId;

  useEffect(() => {
    if (!quote) return;
    const updates = {};
    if (quote.branchId && Number(quote.branchId) !== Number(bookingDraft.branchId)) {
      updates.branchId = Number(quote.branchId);
    }
    if (quote.resortId && Number(quote.resortId) !== Number(bookingDraft.resortId)) {
      updates.resortId = Number(quote.resortId);
    }
    if (Object.keys(updates).length > 0) {
      updateBookingDraft(updates);
    }
  }, [quote, bookingDraft.branchId, bookingDraft.resortId, updateBookingDraft]);

  /** Room type name from admin RoomTypes (`room_types.name`) for cart display before/after quote. */
  const cartSelections = useMemo(() => {
    const lineById = new Map(
      (quote?.roomLines || []).map((line) => [Number(line.room_id ?? line.id), line])
    );

    return roomSelections.map((row) => {
      const id = Number(row.id);
      const line = lineById.get(id);
      const fromQuote = quoteLineRoomTypeName(line);
      const fromCatalog =
        currentRoom && Number(currentRoom.id) === id ? catalogRoomTypeName(currentRoom) : '';
      const type = fromQuote || String(row.type || '').trim() || fromCatalog;
      const branchName =
        String(row.branchName || '').trim() ||
        (currentRoom && Number(currentRoom.id) === id
          ? currentRoom.branchName || currentRoom.raw?.branch?.name || ''
          : '');
      const merged = branchName ? { ...row, branchName } : row;
      return type ? { ...merged, type } : merged;
    });
  }, [roomSelections, quote?.roomLines, currentRoom]);

  const { createBooking, submitting, submitPhase, resetSubmitPhase } = useCreateBooking();

  // Submit guard + idempotency key for this booking attempt. The key stays stable across retries of the
  // same selection and is only rotated when the selection has to change (e.g. availability changed).
  const submitInFlight = useRef(false);
  const clientRequestId = useRef(createClientRequestId());

  const releaseStoredPendingCheckout = async () => {
    if (!user) return;
    await releaseServerPendingCheckoutsExcept(
      null,
      'Guest updated checkout selection before confirming'
    );
  };

  useEffect(() => {
    if (!user || !bookingDraft.checkIn || !bookingDraft.checkOut || !selectedRoomIds.length) {
      return;
    }
    syncPendingCheckoutForSelection({
      roomIds: selectedRoomIds,
      checkIn: bookingDraft.checkIn,
      checkOut: bookingDraft.checkOut,
    });
  }, [
    user,
    bookingDraft.checkIn,
    bookingDraft.checkOut,
    roomIdsKey,
    selectedRoomIds,
  ]);

  // Latest values for the URL <-> draft sync effects (read inside effects without re-triggering them).
  const bookingDraftRef = useRef(bookingDraft);
  const searchParamsRef = useRef(searchParams);
  useEffect(() => {
    bookingDraftRef.current = bookingDraft;
    searchParamsRef.current = searchParams;
  });

  // URL -> draft. Runs on EVERY URL change (top-nav link to another room, back/forward, shared link),
  // not just on first mount, so the selected room and the quote always follow the address bar.
  useEffect(() => {
    const { updates, hasUpdates } = parseBookingQuery(searchParams);
    if (!hasUpdates) return;

    const fromUrl = { ...updates };
    delete fromUrl.step; // wizard step is synced by its own effect below
    const draft = bookingDraftRef.current;
    const draftUpdates = {};

    if (fromUrl.roomIds || fromUrl.roomId) {
      const urlRoomKey = roomIdsSortKey(fromUrl);
      if (urlRoomKey !== roomIdsSortKey(draft)) {
        draftUpdates.roomIds = fromUrl.roomIds ?? [fromUrl.roomId];
        draftUpdates.roomId = draftUpdates.roomIds[0];
        // Room-specific metadata belongs to the previous room; clear it so it is re-derived
        // from the newly selected room instead of leaking into the new quote / summary.
        draftUpdates.roomName = '';
        draftUpdates.roomImage = '';
        draftUpdates.roomTypeId = null;
        draftUpdates.resortName = '';
        draftUpdates.branchName = '';
        draftUpdates.branchId = null;
      }
    }

    ['checkIn', 'checkOut', 'adults', 'children', 'couponCode', 'branchId'].forEach((key) => {
      if (key in fromUrl && fromUrl[key] !== draft[key]) {
        draftUpdates[key] = fromUrl[key];
      }
    });

    if (Object.keys(draftUpdates).length > 0) {
      updateBookingDraft(draftUpdates);
    }
  }, [searchParams, updateBookingDraft]);

  useEffect(() => {
    const urlStep = Number(searchParams.get('step'));
    if (urlStep >= 1 && urlStep <= 3) {
      setStep(urlStep);
    }
  }, [searchParams]);

  // draft -> URL. Only fires when the *draft* (or wizard step) changes. A URL change alone must not
  // write back: the URL -> draft effect above owns that direction, and writing here with a not-yet-updated
  // draft would bounce the address bar back to the previous room.
  const draftSyncSig = JSON.stringify([
    roomIdsKey,
    bookingDraft.checkIn,
    bookingDraft.checkOut,
    bookingDraft.adults,
    bookingDraft.children,
    bookingDraft.couponCode,
    step,
  ]);
  const lastWrittenDraftSig = useRef(
    // If we mounted on a URL that carries a booking selection, wait for it to be applied to the draft first.
    parseBookingQuery(searchParams).hasUpdates ? draftSyncSig : null
  );

  useEffect(() => {
    if (lastWrittenDraftSig.current === draftSyncSig) return;
    lastWrittenDraftSig.current = draftSyncSig;
    if (!selectedRoomIds.length) return;

    const draft = bookingDraftRef.current;
    const nextPath = buildBookingPath({
      roomIds: selectedRoomIds,
      checkIn: draft.checkIn,
      checkOut: draft.checkOut,
      adults: draft.adults,
      children: draft.children,
      couponCode: draft.couponCode,
      step: step > 1 ? step : undefined,
    });
    const currentQuery = searchParamsRef.current.toString();
    const currentPath = currentQuery ? `/booking?${currentQuery}` : '/booking';
    if (nextPath !== currentPath) {
      navigate(nextPath, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSyncSig]);

  const handleChangeRoom = async (targetRoomId) => {
    const id = Number(targetRoomId);
    if (!id) return;
    if (getPendingCheckoutBookingId()) {
      await releaseStoredPendingCheckout();
    }
    setReplacingRoomId(id);
    setBookingWizardStep(step);
    navigate(
      buildRoomsChangePath({
        branchId: activeBranchId,
        replaceRoomId: id,
        checkIn: bookingDraft.checkIn,
        checkOut: bookingDraft.checkOut,
        adults: bookingDraft.adults,
        children: bookingDraft.children,
      })
    );
  };

  const handleAddAnotherRoom = () => {
    clearReplacingRoomId();
    setBookingWizardStep(step);
  };

  const handleRequestRemoveRoom = (targetRoomId) => {
    const id = Number(targetRoomId);
    const fromCart = cartSelections.find((r) => Number(r.id) === id);
    const fromSelections = roomSelections.find((r) => Number(r.id) === id);
    const line = quote?.roomLines?.find((l) => Number(l.room_id ?? l.id) === id);
    const roomNumber =
      line?.room_number ??
      line?.roomNumber ??
      fromCart?.roomNumber ??
      '';
    setRoomToRemove(
      fromCart ||
        fromSelections || {
          id,
          name: bookingDraft.roomName || '',
          type: '',
          roomNumber,
        }
    );
  };

  const handleConfirmRemoveRoom = async () => {
    if (!roomToRemove) return;
    const targetRoomId = roomToRemove.id;
    const isLastRoom = selectedRoomIds.length <= 1;

    if (getPendingCheckoutBookingId()) {
      await releaseStoredPendingCheckout();
    }

    removeRoomFromStay(targetRoomId);
    setRoomToRemove(null);

    if (isLastRoom) {
      clearBookingDraft();
      clearReplacingRoomId();
      clearBookingWizardStep();
      addToast(t('booking.draftClearedReturnCatalog'), 'info');
      navigate(addRoomsBrowsePath);
    } else {
      addToast(t('booking.roomRemoved'), 'info');
    }
  };

  const handleConfirmClearAll = async () => {
    setClearAllConfirmOpen(false);

    if (getPendingCheckoutBookingId()) {
      await releaseStoredPendingCheckout();
    }

    clearBookingDraft();
    clearReplacingRoomId();
    clearBookingWizardStep();

    addToast(t('booking.allRoomsRemovedReturnCatalog'), 'info');

    navigate(addRoomsBrowsePath);
  };

  const addRoomsBrowsePath = buildRoomsAddPath({
    branchId: activeBranchId,
    checkIn: bookingDraft.checkIn,
    checkOut: bookingDraft.checkOut,
    adults: bookingDraft.adults,
    children: bookingDraft.children,
  });

  useEffect(() => {
    if (user) {
      const parts = (user.name || '').split(' ');
      setFirstName(parts[0] || '');
      setLastName(parts.slice(1).join(' ') || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  if (!selectedRoomIds.length) {
    return (
      <div className="w-full min-h-dvh pb-page-safe px-4" style={SITE_PAGE_TOP_STYLE}>
        <EmptyState
          title={t('booking.noRoomTitle', 'Select an accommodation first')}
          description={t(
            'booking.noRoomDesc',
            'Choose a room or villa from our catalogue before starting your reservation.'
          )}
          actionText={t('rooms.pageTitle', 'Browse accommodations')}
          onAction={() => navigate('/rooms')}
        />
      </div>
    );
  }

  // Re-localize from the live catalog object so a language switch updates names immediately
  // (the persisted draft keeps whichever language was active when the room was picked).
  const localizedCurrentRoom = currentRoom ? localize(currentRoom) : null;
  const displayRoomName =
    selectedRoomIds.length > 1
      ? formatRooms(selectedRoomIds.length, language)
      : localizedCurrentRoom?.name || bookingDraft.roomName;
  const displayResortName = localizedCurrentRoom?.resortName || bookingDraft.resortName;

  const stayValidation = validateBookingStay({
    roomId: bookingDraft.roomId,
    roomIds: selectedRoomIds,
    checkIn: bookingDraft.checkIn,
    checkOut: bookingDraft.checkOut,
    adults: bookingDraft.adults,
    t,
  });

  const handleNextStep = async () => {
    if (step === 1) {
      if (!stayValidation.valid) {
        addToast(stayValidation.message, 'error');
        return;
      }
      if (quoteLoading) {
        addToast(t('booking.quoteLoading', 'Calculating your stay total…'), 'info');
        return;
      }
      if (quoteError || !quote) {
        addToast(quoteError || t('booking.quoteRequired', 'A valid quote is required to continue.'), 'error');
        return;
      }
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (step === 2) {
      if (!firstName || !lastName || !email || !phone) {
        addToast(t('booking.guestFieldsRequired'), 'error');
        return;
      }
      if (quoteLoading) {
        addToast(t('booking.quoteLoading', 'Calculating your stay total…'), 'info');
        return;
      }
      if (quoteError || !quote) {
        addToast(quoteError || t('booking.quoteRequired', 'A valid quote is required to continue.'), 'error');
        return;
      }
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (step === 3) {
      // Ref lock (not state): closes the window between the click and `submitting` flipping to true,
      // e.g. while releaseStoredPendingCheckout() is awaited below.
      if (submitting || submitInFlight.current) return;
      submitInFlight.current = true;
      try {
        if (!user) {
          const next = resolveSafeInternalPath(buildBookingReturnPath(searchParams));
          ensureCustomerAuthenticated({
            ...BOOKING_AUTH_GATE,
            returnPath: next,
          });
          return;
        }
        if (quoteLoading) {
          addToast(t('booking.quoteLoading', 'Calculating your stay total…'), 'info');
          return;
        }

        let quoteForSubmit = quote;
        if (!quoteForSubmit) {
          quoteForSubmit = await fetchQuoteNow();
        }
        if (!quoteForSubmit) {
          addToast(
            quoteError || t('booking.quoteRequired', 'A valid quote is required to continue.'),
            'error'
          );
          return;
        }

        await releaseStoredPendingCheckout();

        const special = buildSpecialRequests({
          firstName,
          lastName,
          email,
          phone,
          arrivalTime,
          specialRequests,
        });

        const coupon = (bookingDraft.couponCode || '').trim();

        const branchId = quoteForSubmit.branchId || activeBranchId;
        const finalCheckIn = stayDateTime(
          bookingDraft.checkIn,
          bookingDraft.estimatedArrival || arrivalTime || '14:00'
        );
        const finalCheckOut = stayDateTime(bookingDraft.checkOut, DEFAULT_RESORT_CHECK_OUT_TIME);
        const result = await createBooking(
          mapCustomerBookingPayload(
            {
              resort_id: quoteForSubmit.resortId || bookingDraft.resortId,
              ...(branchId ? { branch_id: Number(branchId) } : {}),
              room_ids: selectedRoomIds,
              check_in: finalCheckIn,
              check_out: finalCheckOut,
              adults: bookingDraft.adults,
              children: bookingDraft.children,
              ...(coupon ? { coupon_code: coupon } : {}),
              special_requests: special,
              client_request_id: clientRequestId.current,
              source: 'website',
              payment_channel:
                paymentMethod === 'counter'
                  ? 'pay_at_resort'
                  : paymentMethod === 'khqr'
                    ? 'online'
                    : 'online',
            },
            { ...bookingDraft, estimatedArrival: bookingDraft.estimatedArrival || arrivalTime }
          )
        );

        if (!result.ok) {
          resetSubmitPhase();
          if (result.availabilityChanged) {
            clientRequestId.current = createClientRequestId();
            setStep(1);
            refetchQuote();
            addToast(
              result.error ||
                t(
                  'booking.availabilityChanged',
                  'This room is no longer available for the selected dates. Your quote has been refreshed.'
                ),
              'error'
            );
          } else {
            addToast(result.error, 'error');
          }
          return;
        }

        const saved = result.booking;
        registerBooking(saved);

        if (saved.status === 'confirmed') {
          clearPendingCheckoutBookingId();
        } else if (saved.apiId) {
          setPendingCheckoutBookingId(saved.apiId);
        }

        addToast(t('booking.created', 'Your reservation has been saved.'), 'success');

        const bookingRef = saved.apiId;

        // `saved` is the mapped booking (pricing.totalUSD); fall back to raw API fields defensively.
        const bookingTotal = Number(
          saved?.pricing?.totalUSD ?? saved?.raw?.total_amount ?? saved?.total_amount ?? 0
        );

        // Free ($0.00) or auto-confirmed stays have nothing to pay: never route to /payment.
        if (bookingTotal <= BOOKING_BALANCE_EPSILON || saved.status === 'confirmed') {
          clearPendingCheckoutBookingId();
          clearBookingDraft();
          navigate(`/booking-confirm?bookingId=${bookingRef}`);
          return;
        }

        if (paymentMethod === 'khqr' || paymentMethod === 'card') {
          const channelQuery = paymentMethod === 'card' ? '&channel=card' : '';
          navigate(`/payment?bookingId=${bookingRef}${channelQuery}`);
        } else {
          navigate(`/booking-confirm?bookingId=${bookingRef}`);
        }
      } finally {
        submitInFlight.current = false;
      }
    }
  };

  const steps = [
    { num: 1, label: t('booking.selection', 'Your Selection') },
    { num: 2, label: t('booking.guestDetails', 'Guest Details') },
    { num: 3, label: t('booking.payment', 'Payment') },
    { num: 4, label: t('booking.confirmation', 'Confirmation') },
  ];

  return (
    <div className="w-full min-h-dvh pb-page-safe bg-bg" style={SITE_PAGE_TOP_STYLE}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-12">
          <div className="flex items-center justify-between max-w-2xl mx-auto relative">
            <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-border -translate-y-1/2 z-0" />
            {steps.map((s) => {
              const isCompleted = step > s.num;
              const isCurrent = step === s.num;
              return (
                <div key={s.num} className="relative z-10 flex flex-col items-center">
                  <motion.div
                    layout
                    animate={{
                      scale: isCurrent && !reduced ? 1.05 : 1,
                    }}
                    transition={transition(duration.micro)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                      isCompleted
                        ? 'bg-gold text-slate-950 font-bold'
                        : isCurrent
                          ? 'bg-gold/20 text-gold border-2 border-gold'
                          : 'bg-surface border border-border text-muted'
                    }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4" /> : s.num}
                  </motion.div>
                  <span
                    className={`text-[11px] mt-2 font-medium uppercase tracking-wider ${
                      isCurrent || isCompleted ? 'text-gold' : 'text-muted'
                    }`}
                  >
                    {s.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="booking-step-1"
                {...stepMotion}
                transition={transition(duration.page)}
                className="bg-surface border border-border p-6 sm:p-8 rounded-[var(--radius-card)] space-y-6 text-left"
              >
                <div className="pb-4 border-b border-border">
                  <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                    {bookingStepOfLabel(1)}
                  </span>
                  <h2 className="text-2xl font-serif font-bold text-text mt-0">
                    {t('booking.reviewSelected', 'Review Selected Quarters')}
                  </h2>
                </div>

                <MultiRoomCart
                  selections={
                    cartSelections.length
                      ? cartSelections
                      : currentRoom
                        ? [
                            {
                              id: currentRoom.id,
                              name: displayRoomName || currentRoom.name,
                              image: bookingDraft.roomImage || currentRoom.featuredImage,
                              resortName: currentRoom.resortName,
                              branchName:
                                currentRoom.branchName ||
                                bookingDraft.branchName ||
                                currentRoom.raw?.branch?.name ||
                                '',
                              type: catalogRoomTypeName(currentRoom),
                            },
                          ]
                        : []
                  }
                  roomLines={quote?.roomLines}
                  currency={currency}
                  onRemove={handleRequestRemoveRoom}
                  onChangeRoom={handleChangeRoom}
                  onAddRooms={handleAddAnotherRoom}
                  onClearAll={() => setClearAllConfirmOpen(true)}
                  adults={bookingDraft.adults}
                  children={bookingDraft.children}
                  addRoomsPath={addRoomsBrowsePath}
                  t={t}
                  language={language}
                  defaultBranchName={bookingDraft.branchName || ''}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-[var(--radius-button)] bg-bg border border-border/80 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase text-muted font-medium block">
                      {t('search.checkIn', 'Check-In Date')}
                    </label>
                    <input
                      type="date"
                      value={bookingDraft.checkIn}
                      min={todayLocalIso()}
                      onChange={(e) => {
                        const shifted = shiftStayForCheckIn(
                          e.target.value,
                          bookingDraft.checkIn,
                          bookingDraft.checkOut
                        );
                        updateBookingDraft({
                          checkIn: shifted.checkIn,
                          checkOut: shifted.checkOut,
                          nights: shifted.nights,
                        });
                      }}
                      className="w-full bg-surface border border-border text-text rounded p-2 focus:outline-none focus:border-gold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase text-muted font-medium block">
                      {t('search.checkOut', 'Check-Out Date')}
                    </label>
                    <input
                      type="date"
                      value={bookingDraft.checkOut}
                      min={addDaysToIso(bookingDraft.checkIn || todayLocalIso(), 1)}
                      onChange={(e) => {
                        const newOut = e.target.value;
                        if (!newOut || newOut <= bookingDraft.checkIn) return;
                        updateBookingDraft({
                          checkOut: newOut,
                          nights: nightsBetweenLocalIso(bookingDraft.checkIn, newOut),
                        });
                      }}
                      className="w-full bg-surface border border-border text-text rounded p-2 focus:outline-none focus:border-gold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase text-muted font-medium block">
                      {t('search.adultsLabel', 'Adult guests')}
                    </label>
                    <select
                      value={bookingDraft.adults}
                      onChange={(e) => updateBookingDraft({ adults: Number(e.target.value) })}
                      className="w-full bg-surface border border-border text-text rounded p-2 focus:outline-none focus:border-gold cursor-pointer"
                    >
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? t('search.adult', 'Adult') : t('search.adults', 'Adults')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase text-muted font-medium block">
                      {t('search.childrenLabel', 'Children (under 12)')}
                    </label>
                    <select
                      value={bookingDraft.children}
                      onChange={(e) => updateBookingDraft({ children: Number(e.target.value) })}
                      className="w-full bg-surface border border-border text-text rounded p-2 focus:outline-none focus:border-gold cursor-pointer"
                    >
                      {[0, 1, 2].map((n) => (
                        <option key={n} value={n}>
                          {n === 0
                            ? `0 — ${t('search.noChildren', 'None')}`
                            : `${n} ${n === 1 ? t('search.child', 'Child') : t('search.children', 'Children')}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {roomAvailability?.length > 0 ? (
                  <RoomUnavailablePanel
                    rooms={roomAvailability}
                    language={language}
                    t={t}
                    requestedCheckIn={bookingDraft.checkIn}
                    requestedCheckOut={bookingDraft.checkOut}
                    onUseCheckInDate={(dates) => updateBookingDraft(dates)}
                  />
                ) : (
                  quoteError && (
                    <ErrorState
                      title={t('booking.availabilityTitle', 'Room unavailable')}
                      message={quoteError}
                    />
                  )
                )}

                <div className="flex justify-end pt-4 border-t border-border">
                  <Button
                    variant="gold"
                    size="md"
                    onClick={handleNextStep}
                    disabled={quoteLoading}
                    rightIcon={quoteLoading ? undefined : <ArrowRight className="w-4 h-4" />}
                  >
                    {quoteLoading ? (
                      <span className="inline-flex items-center gap-2">
                        <Spinner iconOnly iconClassName="w-4 h-4 text-stone-950" />
                        {t('booking.calculatingQuote', 'Updating rate...')}
                      </span>
                    ) : (
                      t('booking.proceedGuest', 'Proceed to Guest Details')
                    )}
                  </Button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="booking-step-2"
                {...stepMotion}
                transition={transition(duration.page)}
                className="bg-surface border border-border p-6 sm:p-8 rounded-[var(--radius-card)] space-y-6 text-left"
              >
                <div className="flex items-center justify-between pb-4 border-b border-border">
                  <div>
                    <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                      {bookingStepOfLabel(2)}
                    </span>
                    <h2 className="text-2xl font-serif font-bold text-text">
                      {t('booking.residentLogistics', 'Resident Contact & Logistics')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs text-muted hover:text-text flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t('common.back', 'Back')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label={t('booking.firstName', 'First Name')}
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                  <Input
                    label={t('booking.lastName', 'Last Name')}
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label={t('contact.email', 'Email Address')}
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <Input
                    label={t('contact.phone', 'Mobile Telephone')}
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-text-secondary block">
                    {t('booking.arrivalTime', 'Estimated Arrival Time at Resort')}
                  </label>
                  <select
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="w-full bg-surface border border-border text-text rounded-[var(--radius-input)] p-2.5 text-sm focus:outline-none focus:border-gold cursor-pointer"
                  >
                    <option value="12:00">12:00 PM</option>
                    <option value="14:00">2:00 PM</option>
                    <option value="16:00">4:00 PM</option>
                    <option value="18:00">6:00 PM</option>
                    <option value="20:00">8:00 PM</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-text-secondary block">
                    {t('booking.specialRequests', 'Special Requests & Dietary Requirements')}
                  </label>
                  <textarea
                    rows={3}
                    value={specialRequests}
                    onChange={(e) => setSpecialRequests(e.target.value)}
                    className="w-full rounded-[var(--radius-input)] bg-surface border border-border text-text text-sm p-3 focus:outline-none focus:border-gold"
                  />
                </div>

                <div className="flex justify-between items-center pt-4 border-t border-border">
                  <Button variant="outline" size="sm" onClick={() => setStep(1)}>
                    {t('common.back', 'Back')}
                  </Button>
                  <Button
                    variant="gold"
                    size="md"
                    onClick={handleNextStep}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    {t('booking.continuePayment', 'Continue to Payment')}
                  </Button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="booking-step-3"
                {...stepMotion}
                transition={transition(duration.page)}
                className="bg-surface border border-border p-6 sm:p-8 rounded-[var(--radius-card)] space-y-6 text-left"
              >
                <div className="flex items-center justify-between pb-4 border-b border-border">
                  <div>
                    <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                      {bookingStepOfLabel(3)}
                    </span>
                    <h2 className="text-2xl font-serif font-bold text-text">
                      {t('booking.chooseSettlement', 'Choose Settlement Method')}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs text-muted hover:text-text flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t('common.back', 'Back')}</span>
                  </button>
                </div>

                {!user && (
                  <p className="text-xs text-gold bg-gold/10 border border-gold/30 rounded p-3">
                    {t(
                      'booking.signInToComplete',
                      'Sign in to your resident account to confirm this reservation.'
                    )}
                  </p>
                )}

                <div className="space-y-3">
                  <label
                    onClick={() => setPaymentMethod('khqr')}
                    className={`flex items-start gap-4 p-4 rounded-[var(--radius-button)] border transition-all cursor-pointer ${
                      paymentMethod === 'khqr'
                        ? 'bg-gold/10 border-gold shadow-md'
                        : 'bg-surface border-border hover:border-gold/40'
                    }`}
                  >
                    <input type="radio" name="payment" checked={paymentMethod === 'khqr'} readOnly className="mt-1 accent-gold" />
                    <div className="space-y-1 flex-1">
                      <span className="font-bold text-sm text-text flex items-center gap-2">
                        <QrCode className="w-4 h-4 text-gold" />
                        {t('booking.khqrTitle', 'KHQR (Bakong / All Cambodian Mobile Banking)')}
                      </span>
                    </div>
                  </label>

                  <label
                    onClick={() => setPaymentMethod('counter')}
                    className={`flex items-start gap-4 p-4 rounded-[var(--radius-button)] border transition-all cursor-pointer ${
                      paymentMethod === 'counter'
                        ? 'bg-gold/10 border-gold shadow-md'
                        : 'bg-surface border-border hover:border-gold/40'
                    }`}
                  >
                    <input type="radio" name="payment" checked={paymentMethod === 'counter'} readOnly className="mt-1 accent-gold" />
                    <div className="space-y-1 flex-1">
                      <span className="font-bold text-sm text-text flex items-center gap-2">
                        <Building className="w-4 h-4 text-gold" />
                        {t('booking.counterTitle', 'Settle Upon Arrival at Sanctuary')}
                      </span>
                    </div>
                  </label>

                  <label
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-start gap-4 p-4 rounded-[var(--radius-button)] border transition-all cursor-pointer ${
                      paymentMethod === 'card'
                        ? 'bg-gold/10 border-gold shadow-md'
                        : 'bg-surface border-border hover:border-gold/40'
                    }`}
                  >
                    <input type="radio" name="payment" checked={paymentMethod === 'card'} readOnly className="mt-1 accent-gold" />
                    <div className="space-y-1 flex-1">
                      <span className="font-bold text-sm text-text flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-gold" />
                        {t('booking.cardTitle', 'International Credit / Debit Card')}
                      </span>
                      <p className="text-[11px] text-muted leading-relaxed">
                        {t(
                          'booking.cardDesc',
                          'Pay securely via Credit/Debit Card (Stripe) or Bakong KHQR upon confirming your stay.',
                        )}
                      </p>
                    </div>
                  </label>
                </div>

                <div className="flex justify-between items-center pt-4 border-t border-border">
                  <Button variant="outline" size="sm" onClick={() => setStep(2)}>
                    {t('common.back', 'Back')}
                  </Button>
                  <Button
                    variant="gold"
                    size="lg"
                    onClick={handleNextStep}
                    disabled={submitting || submitPhase === 'success'}
                  >
                    {submitPhase === 'success'
                      ? t('booking.saved', 'Reservation saved')
                      : submitting
                        ? t('booking.submitting', 'Saving reservation…')
                        : paymentMethod === 'khqr'
                          ? t('booking.generateQr', 'Confirm & Continue to KHQR')
                          : paymentMethod === 'card'
                            ? t('booking.continuePayment', 'Continue to Payment')
                            : t('booking.authorizeConfirm', 'Confirm Reservation')}
                  </Button>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>

          <aside className="space-y-6">
            <BookingSummaryDrawer
              t={t}
              language={language}
              currency={currency}
              quote={quote}
              quoteLoading={quoteLoading}
              bookingDraft={bookingDraft}
              updateBookingDraft={updateBookingDraft}
              validateCustomerCoupon={validateCustomerCoupon}
              addToast={addToast}
              refetchQuote={refetchQuote}
              displayRoomName={displayRoomName}
              displayResortName={displayResortName}
              selectionByRoomId={selectionByRoomId}
              resolveDisplayRoomType={resolveDisplayRoomType}
              formatRoomTypeAndNumber={formatRoomTypeAndNumber}
            />

            <div className="p-3.5 rounded bg-surface-elevated border border-border/80 text-[11px] text-muted space-y-1.5">
              <div className="flex items-center gap-1.5 text-text font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>{t('booking.quoteGuarantee', 'Authoritative quote from Solara')}</span>
              </div>
              <p>
                {t(
                  'booking.quoteGuaranteeDesc',
                  'Totals include resort taxes and service charges as configured by the property. Final amount is re-verified when your booking is saved.'
                )}
              </p>
            </div>
          </aside>
        </div>
      </div>
      <CancelRoomConfirmDialog
        isOpen={Boolean(roomToRemove)}
        onClose={() => setRoomToRemove(null)}
        onConfirm={handleConfirmRemoveRoom}
        room={roomToRemove}
        isLastRoom={selectedRoomIds.length <= 1}
        hasPendingHold={Boolean(getPendingCheckoutBookingId())}
        t={t}
      />
      <CancelRoomConfirmDialog
        isOpen={clearAllConfirmOpen}
        onClose={() => setClearAllConfirmOpen(false)}
        onConfirm={handleConfirmClearAll}
        isClearAll
        roomCount={selectedRoomIds.length}
        hasPendingHold={Boolean(getPendingCheckoutBookingId())}
        t={t}
      />
    </div>
  );
};
