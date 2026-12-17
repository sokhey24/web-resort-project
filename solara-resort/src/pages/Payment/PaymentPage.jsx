import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { useMotionPresets } from '../../motion/useMotionPresets.js';
import {
  Clock,
  CheckCircle2,
  Loader2,
  CreditCard,
  ShieldAlert,
  Phone,
  MessageCircle,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { UnifiedPageLoader } from '../../components/common/UnifiedPageLoader.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { getKhrRate } from '../../store/pricingSettings.js';
import { formatCountdown, formatKhqrAmount, secondsUntil } from '../../util/khqr.js';
import { useBookingDetail } from '../../hooks/useBooking.js';
import { useKhqrSession } from '../../hooks/useKhqrSession.js';
import StripeCardCheckout from '../../components/payment/StripeCardCheckout.jsx';
import { abandonPendingCheckoutBooking, releaseBookingHold } from '../../services/api/bookingApi.js';
import { CancelRoomConfirmDialog } from '../../components/booking/CancelRoomConfirmDialog.jsx';
import {
  buildRoomsAddPath,
  clearBookingWizardStep,
  clearReplacingRoomId,
} from '../../util/bookingRoomWorkflow.js';
import { buildBookingPath } from '../../util/bookingSelection.js';
import { BOOKING_BALANCE_EPSILON, bookingNeedsPayment } from '../../util/mapBooking.js';
import { ROUTES } from '../../config/routes.js';
import { SITE_PAGE_TOP_STYLE } from '../../util/layoutMetrics.js';
import {
  clearPendingCheckoutBookingId,
  setPendingCheckoutBookingId,
} from '../../util/checkoutSession.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';

export const PaymentPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const bookingId = searchParams.get('bookingId');
  const { currency, t, language, refreshMyBookings, addToast, clearBookingDraft } = useApp();
  const { reduced, scaleIn, transition, duration } = useMotionPresets();

  const { booking, error, reload } = useBookingDetail(bookingId);

  useDocumentMeta({
    title: t('booking.payment', 'Payment'),
    description: t(
      'payment.scanInstructions',
      'Please scan the QR code below with your banking app'
    ),
    canonicalPath: `${ROUTES.payment}${location.search}`,
    noindex: true,
  });

  // Stripe appends these when a bank's 3D Secure step redirects back to return_url.
  const stripeIntentParam = searchParams.get('payment_intent');
  const stripeRedirectStatus = searchParams.get('redirect_status');
  const stripeRedirect = useMemo(
    () =>
      stripeIntentParam
        ? { intentId: stripeIntentParam, redirectStatus: stripeRedirectStatus || '' }
        : null,
    [stripeIntentParam, stripeRedirectStatus]
  );

  // The URL is the source of truth so refresh, back/forward and 3DS returns keep the card tab.
  const paymentChannel =
    searchParams.get('channel') === 'card' || stripeRedirect ? 'card' : 'khqr';

  const selectChannel = useCallback(
    (channel) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (channel === 'card') next.set('channel', 'card');
          else next.delete('channel');
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const clearStripeRedirect = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        ['payment_intent', 'payment_intent_client_secret', 'redirect_status'].forEach((key) =>
          next.delete(key)
        );
        next.set('channel', 'card');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [holdTick, setHoldTick] = useState(0);
  const holdReleaseStarted = useRef(false);
  const holdZeroHandled = useRef(false);

  const amountOwed = useMemo(() => {
    if (!booking) return 0;
    const total = Number(booking.pricing?.totalUSD ?? 0);
    const balance = Number(booking.balanceDue ?? 0);
    if (
      booking.status === 'pending' &&
      total > 0.009 &&
      balance <= 0.009
    ) {
      return total;
    }
    return Math.max(0, balance);
  }, [booking]);

  const isPaidFromBooking = useMemo(() => {
    if (!booking) return false;
    // A booking that still owes money is never "paid", whatever its flags say.
    if (bookingNeedsPayment(booking)) return false;
    // A zero balance alone is not proof: require a settled payment record from the API.
    return booking.paymentStatus === 'paid' && booking.hasVerifiedPayment === true;
  }, [booking]);

  const releaseHoldOnly = useCallback(async () => {
    const apiId = booking?.apiId ?? bookingId;
    if (apiId) {
      try {
        await releaseBookingHold(apiId);
      } catch {
        // Hold may already be released.
      }
    }
    clearPendingCheckoutBookingId();
  }, [booking?.apiId, bookingId]);

  const releaseCheckoutInventory = useCallback(async ({ guarded = false } = {}) => {
    if (guarded) {
      if (holdReleaseStarted.current) return;
      holdReleaseStarted.current = true;
    }
    await releaseHoldOnly();
  }, [releaseHoldOnly]);

  const roomsBrowsePath = useMemo(() => {
    if (!booking?.checkIn || !booking?.checkOut) return '/rooms';
    const qs = new URLSearchParams({
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
    });
    const adults = booking.guests?.adults ?? booking.adults;
    if (adults) qs.set('adults', String(adults));
    const children = booking.guests?.children ?? booking.children;
    if (children != null) qs.set('children', String(children));
    return `/rooms?${qs.toString()}`;
  }, [booking]);

  const rebookPath = useMemo(() => {
    const roomIdsFromRaw = booking?.raw?.rooms?.map((r) => r.id).filter(Boolean);
    const ids = booking?.roomIds?.length ? booking.roomIds : roomIdsFromRaw;
    if (!ids?.length || !booking?.checkIn || !booking?.checkOut) return roomsBrowsePath;
    return buildBookingPath({
      roomIds: ids,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      adults: booking.guests?.adults ?? booking.adults,
      children: booking.guests?.children ?? booking.children,
      step: 1,
    });
  }, [booking, roomsBrowsePath]);

  const openConcierge = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('solara:open-concierge'));
    }
  }, []);

  const conciergeHotline = t('lookup.hotline', '+855 23 999 888');
  const conciergeTel = `tel:${conciergeHotline.replace(/\s/g, '')}`;

  const renderReconciliationReview = () => {
    const amountLabel = formatKhqrAmount(displayAmount, payCurrency);
    const refCode = booking.confirmationCode ?? booking.id;

    return (
      <div
        className="w-full min-h-dvh pb-page-safe bg-bg flex items-center justify-center"
        style={SITE_PAGE_TOP_STYLE}
      >
        <div className="max-w-lg w-full mx-auto px-4 sm:px-6">
          <div className="bg-surface border border-amber-500/35 rounded-[var(--radius-modal)] p-8 sm:p-10 shadow-2xl space-y-6 text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-semibold uppercase tracking-wider">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden />
              {t('payment.reconciliationBadge')}
            </div>
            <h1 className="text-xl sm:text-2xl font-serif font-bold text-text">
              {t('payment.reconciliationTitle')}
            </h1>
            <p className="text-sm sm:text-[15px] text-text-secondary leading-relaxed text-left sm:text-center">
              {t('payment.reconciliationMessage', { amount: amountLabel })}
            </p>
            <motion.div
              className="flex flex-col sm:flex-row gap-3 justify-center pt-2"
              {...scaleIn()}
              transition={transition(duration.button)}
            >
              <a
                href={conciergeTel}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-gold/40 text-gold hover:bg-gold/10 text-xs font-medium uppercase tracking-wider transition-colors"
              >
                <Phone className="w-4 h-4" aria-hidden />
                {t('payment.contactConcierge')}
              </a>
              <button
                type="button"
                onClick={openConcierge}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border text-text hover:bg-surface-hover text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" aria-hidden />
                {t('payment.chatConcierge')}
              </button>
              <Button
                variant="gold"
                onClick={() =>
                  navigate(`${ROUTES.bookingLookup}?ref=${encodeURIComponent(refCode)}`)
                }
              >
                {t('payment.viewBookingStatus')}
              </Button>
            </motion.div>
          </div>
        </div>
      </div>
    );
  };

  const renderPaymentExpired = () => (
    <div className="w-full min-h-dvh pb-page-safe bg-bg" style={SITE_PAGE_TOP_STYLE}>
      <div className="max-w-lg mx-auto px-4 space-y-4 text-center">
      <h2 className="text-xl font-serif font-bold text-text">
        {t('payment.paymentExpiredTitle', 'Payment Window Expired')}
      </h2>
      <p className="text-sm text-muted">
        {t(
          'payment.paymentExpiredDesc',
          'The time limit for this payment has ended and the room reservation hold has been released.'
        )}
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
        <Button variant="gold" onClick={() => navigate(rebookPath)}>
          {t('payment.rebookRoom', 'Try Re-booking')}
        </Button>
        <Button variant="outline" onClick={() => navigate(roomsBrowsePath)}>
          {t('payment.browseRooms', 'Browse Accommodations')}
        </Button>
      </div>
      </div>
    </div>
  );

  const handleHoldExpired = useCallback(async () => {
    await releaseCheckoutInventory({ guarded: true });
  }, [releaseCheckoutInventory]);

  const handlePaid = useCallback(
    async (channel = 'khqr') => {
      clearPendingCheckoutBookingId();
      await refreshMyBookings();
      const fresh = await reload();
      if (fresh?.isReconciling) {
        addToast(t('payment.reconciliationToast'), 'info');
        return;
      }
      const message =
        channel === 'card'
          ? t('payment.cardApproved', 'Card payment confirmed.')
          : t('payment.approved', 'Payment confirmed by Bakong.');
      addToast(message, 'success');
      navigate(`/booking-confirm?bookingId=${booking?.apiId ?? bookingId}`);
    },
    [addToast, booking?.apiId, bookingId, navigate, refreshMyBookings, reload, t]
  );

  const handleCardPaid = useCallback(() => handlePaid('card'), [handlePaid]);
  const switchToKhqr = useCallback(() => selectChannel('khqr'), [selectChannel]);

  useEffect(() => {
    holdReleaseStarted.current = false;
    holdZeroHandled.current = false;
  }, [booking?.apiId, bookingId]);

  // Zero-total stays (100% coupon / promotion) never need a payment session.
  const isFreeBooking = useMemo(() => {
    if (!booking) return false;
    const total = Number(booking.pricing?.totalUSD ?? booking.total_amount ?? 0);
    return total <= BOOKING_BALANCE_EPSILON;
  }, [booking]);

  useEffect(() => {
    if (isFreeBooking || isPaidFromBooking || !booking?.holdExpiresAt) return undefined;
    const iv = setInterval(() => setHoldTick((n) => n + 1), 1000);
    return () => clearInterval(iv);
  }, [booking?.holdExpiresAt, isFreeBooking, isPaidFromBooking]);

  const reservationHoldSeconds = useMemo(() => {
    if (!booking?.holdExpiresAt || isFreeBooking || isPaidFromBooking) return null;
    return secondsUntil(booking.holdExpiresAt);
    // holdTick drives a once-per-second refresh of the countdown label
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.holdExpiresAt, holdTick, isFreeBooking, isPaidFromBooking]);

  const reservationHoldLabel = useMemo(() => {
    if (reservationHoldSeconds == null) return null;
    return formatCountdown(reservationHoldSeconds);
  }, [reservationHoldSeconds]);

  useEffect(() => {
    if (!booking?.apiId) return;
    if (booking.status === 'confirmed' || !bookingNeedsPayment(booking)) {
      clearPendingCheckoutBookingId();
      return;
    }
    if (booking.status === 'pending' && bookingNeedsPayment(booking)) {
      setPendingCheckoutBookingId(booking.apiId);
    }
  }, [booking]);

  useEffect(() => {
    if (isFreeBooking) clearPendingCheckoutBookingId();
  }, [isFreeBooking]);

  // Webhook already settled it before the 3DS redirect landed: the paid view replaces the form.
  useEffect(() => {
    if (stripeRedirect && isPaidFromBooking) clearStripeRedirect();
  }, [clearStripeRedirect, isPaidFromBooking, stripeRedirect]);

  const khqrEnabled = Boolean(
    booking && !isFreeBooking && !isPaidFromBooking && paymentChannel === 'khqr'
  );

  const handleReconciliation = useCallback(async () => {
    clearPendingCheckoutBookingId();
    await refreshMyBookings();
    await reload();
    addToast(t('payment.reconciliationToast'), 'info');
  }, [addToast, refreshMyBookings, reload, t]);

  const khqr = useKhqrSession(booking?.apiId ?? bookingId, {
    enabled: khqrEnabled,
    holdExpiresAt: booking?.holdExpiresAt ?? null,
    onHoldExpired: handleHoldExpired,
    onPaid: () => handlePaid('khqr'),
    onReconciliation: handleReconciliation,
    qrEmptyLabel: t('payment.qrUnavailable'),
  });

  useEffect(() => {
    if (!booking?.holdExpiresAt || isFreeBooking || isPaidFromBooking) return;
    khqr.syncHoldExpiry?.(booking.holdExpiresAt);
  }, [booking?.holdExpiresAt, isFreeBooking, isPaidFromBooking, khqr.syncHoldExpiry]);

  useEffect(() => {
    if (isFreeBooking || isPaidFromBooking || !booking?.apiId) return undefined;
    if (khqr.phase === 'success' || khqr.phase === 'hold_expired') return undefined;
    // Silent: keeps the page (and the mounted Stripe PaymentElement / KHQR panel) on screen.
    const id = setInterval(() => {
      reload({ silent: true });
    }, 45_000);
    return () => clearInterval(id);
  }, [booking?.apiId, isFreeBooking, isPaidFromBooking, khqr.phase, reload]);

  useEffect(() => {
    if (reservationHoldSeconds == null || reservationHoldSeconds > 0) return;
    if (holdZeroHandled.current || isPaidFromBooking || isFreeBooking) return;
    if (khqr.phase === 'success' || khqr.phase === 'verifying') return;
    holdZeroHandled.current = true;
    if (paymentChannel === 'card') {
      void handleHoldExpired();
    }
  }, [
    reservationHoldSeconds,
    isPaidFromBooking,
    isFreeBooking,
    khqr.phase,
    paymentChannel,
    handleHoldExpired,
  ]);

  // Rooms shown in the shared cancel dialog (same component as the booking step).
  const cancelDialogRooms = useMemo(() => {
    const list = Array.isArray(booking?.rooms) ? booking.rooms : [];
    if (list.length > 0) {
      return list.map((room) => ({
        id: room.id,
        name: room.label || booking?.roomName || '',
        roomNumber: room.roomNumber || '',
      }));
    }
    return [
      {
        id: booking?.apiId ?? bookingId,
        name: booking?.roomName || '',
        roomNumber: booking?.roomNumber || '',
      },
    ];
  }, [booking, bookingId]);

  const handleCancelPayment = useCallback(async () => {
    if (isCancelling) return;
    if (khqr.phase === 'success') {
      addToast(t('payment.approved', 'Payment Approved'), 'success');
      return;
    }
    if (khqr.phase === 'verifying') {
      addToast(t('payment.cancelBlockedProcessing'), 'info');
      return;
    }
    setIsCancelling(true);
    holdReleaseStarted.current = true; // stops the hold-expiry timer from releasing a second time
    khqr.cleanup();

    const apiId = booking?.apiId ?? bookingId;
    const browsePath = buildRoomsAddPath({
      branchId: booking?.branchId,
      checkIn: booking?.checkIn,
      checkOut: booking?.checkOut,
      adults: booking?.guests?.adults ?? booking?.adults,
      children: booking?.guests?.children ?? booking?.children,
    });

    try {
      await abandonPendingCheckoutBooking(apiId, { reason: 'Guest cancelled payment' });
    } catch {
      // Hold / booking may already be released or cancelled.
    }

    clearPendingCheckoutBookingId();
    clearBookingDraft();
    clearReplacingRoomId();
    clearBookingWizardStep();
    await refreshMyBookings?.();

    addToast(
      t('payment.cancelDraftCleared', 'Reservation draft cleared. Returned to room catalogue.'),
      'info'
    );
    setIsCancelConfirmOpen(false);
    navigate(browsePath);
  }, [
    addToast,
    booking,
    bookingId,
    clearBookingDraft,
    isCancelling,
    khqr,
    navigate,
    t,
    refreshMyBookings,
  ]);

  const displayAmount = useMemo(() => {
    if (paymentChannel === 'khqr' && khqr.payment?.amount != null) {
      return khqr.payment.amount;
    }
  return amountOwed;
  }, [amountOwed, khqr.payment?.amount, paymentChannel]);

  const payCurrency =
    paymentChannel === 'khqr' && khqr.payment?.currency
      ? khqr.payment.currency
      : 'USD';

  const showKhrEstimate = payCurrency === 'USD';
  const amountKHR = useMemo(() => {
    if (!showKhrEstimate) return Math.round(displayAmount);
    const bookingTotalUsd = Number(booking?.pricing?.totalUSD ?? 0);
    const bookingTotalKhr = booking?.pricing?.totalKHR;
    if (bookingTotalKhr != null && bookingTotalUsd > 0) {
      return Math.round((displayAmount / bookingTotalUsd) * Number(bookingTotalKhr));
    }
    return Math.round((Number(displayAmount) || 0) * getKhrRate());
  }, [booking?.pricing?.totalKHR, booking?.pricing?.totalUSD, displayAmount, showKhrEstimate]);

  // Full-screen loader only until this booking first loads; later reloads update in place so the
  // card form never unmounts. A booking from a previous ?bookingId does not count as loaded.
  const bookingLoaded = Boolean(booking) && String(booking.apiId) === String(bookingId);
  if (!bookingLoaded && !error) {
    return (
      <UnifiedPageLoader message={t('common.loadingBooking')} />
    );
  }

  if (error || !booking) {
    return (
      <div className="w-full min-h-dvh pb-page-safe bg-bg px-4" style={SITE_PAGE_TOP_STYLE}>
        <div className="max-w-lg mx-auto">
        <ErrorState
          title={t('payment.loadError', 'Unable to load payment')}
          message={error || t('payment.notFound', 'Booking not found.')}
          onRetry={reload}
          retryText={t('common.tryAgain', 'Try again')}
        />
        </div>
      </div>
    );
  }

  const showReconciliation =
    !isFreeBooking &&
    (khqr.phase === 'reconciliation_needed' || booking.isReconciling);

  if (showReconciliation) {
    return renderReconciliationReview();
  }

  if (
    booking.checkoutHoldExpired &&
    !isFreeBooking &&
    !isPaidFromBooking &&
    !booking.isReconciling &&
    khqr.phase !== 'hold_expired' &&
    khqr.phase !== 'reconciliation_needed'
  ) {
    return renderPaymentExpired();
  }

  if (khqr.phase === 'hold_expired' && !isFreeBooking && !isPaidFromBooking) {
    return renderPaymentExpired();
  }

  const primaryLabel = formatKhqrAmount(displayAmount, payCurrency);
  const showPaid = isPaidFromBooking || khqr.phase === 'success';
  const isGenerating = khqr.phase === 'generating';
  const isFailed = khqr.phase === 'failed';
  const isExpired = khqr.phase === 'expired' || khqr.phase === 'cancelled';
  const activeHoldSeconds =
    paymentChannel === 'card' && reservationHoldSeconds != null
      ? reservationHoldSeconds
      : khqr.secondsLeft;
  const activeHoldCountdown =
    paymentChannel === 'card' && reservationHoldLabel != null
      ? reservationHoldLabel
      : khqr.countdown;
  const isTimerUrgent = activeHoldSeconds < 60;

  const headerEyebrow = isFreeBooking
    ? null
    : paymentChannel === 'card'
      ? t('payment.stripeSecure', 'Secure card checkout · Stripe')
      : t('payment.nbcBakong', 'National Bank of Cambodia · Bakong');

  const headerTitle = isFreeBooking
    ? null
    : paymentChannel === 'card'
      ? t('payment.cardTitle', 'Pay with credit or debit card')
      : t('payment.scanTitle', 'Scan KHQR to Settle Sanctuary Stay');

  return (
    <div
      className="w-full min-h-dvh pb-page-safe bg-bg flex items-center justify-center transition-opacity duration-300 opacity-100"
      style={SITE_PAGE_TOP_STYLE}
    >
      <div className="max-w-2xl w-full mx-auto px-4 sm:px-6">
        <div className="bg-surface border border-border rounded-[var(--radius-modal)] p-8 sm:p-10 shadow-2xl space-y-8 text-center">
          <div className="space-y-2">
            {headerEyebrow && (
              <span className="text-xs uppercase tracking-[0.25em] text-gold font-bold block">
                {headerEyebrow}
              </span>
            )}
            {headerTitle && (
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-text">
                {headerTitle}
              </h1>
            )}
            <p className="text-xs text-muted">
              {t('confirm.code', 'Reservation')} #{booking.id} · {booking.roomName} at {booking.resortName}
            </p>
          </div>

          {!isFreeBooking && (
          <div className="p-4 rounded-[var(--radius-card)] bg-bg border border-border/80 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-left">
              <span className="text-[10px] uppercase text-muted block">
                {t('payment.amount', 'Settlement Amount')}
              </span>
              <span className="text-2xl font-bold font-serif text-gold">{primaryLabel}</span>
            </div>
            {showKhrEstimate && paymentChannel === 'khqr' && (
              <div className="text-right">
                <span className="text-[10px] uppercase text-muted block">
                  {t('payment.khrValue', 'Cambodian Riel Value (estimate)')}
                </span>
                <span className="text-base font-semibold text-text">
                  ៛{amountKHR.toLocaleString()} KHR
                </span>
              </div>
            )}
          </div>
          )}

          {!showPaid && !isFreeBooking && (
            <div className="flex justify-center gap-2 text-xs flex-wrap">
              <button
                type="button"
                onClick={() => selectChannel('khqr')}
                className={`px-3 py-1.5 rounded-[var(--radius-button)] border cursor-pointer ${
                  paymentChannel === 'khqr'
                    ? 'border-gold bg-gold/15 text-gold'
                    : 'border-border text-muted'
                }`}
              >
                {t('payment.khqrOption', 'KHQR (Bakong)')}
              </button>
              <button
                type="button"
                onClick={() => selectChannel('card')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-button)] border cursor-pointer ${
                  paymentChannel === 'card'
                    ? 'border-gold bg-gold/15 text-gold'
                    : 'border-border text-muted'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" aria-hidden />
                {t('payment.cardOption', 'Card')}
              </button>
            </div>
          )}

          {isFreeBooking ? (
            <div className="p-8 text-center bg-stone-900/60 border border-amber-500/30 rounded-2xl space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" aria-hidden />
              </div>
              <h2 className="text-xl font-serif text-stone-100">
                {t('payment.complimentaryTitle', 'Complimentary Reservation')}
              </h2>
              <p className="text-sm text-stone-400 max-w-md mx-auto">
                {t(
                  'payment.complimentaryDesc',
                  'This stay does not require any payment. Your reservation is confirmed.'
                )}
              </p>
              <button
                type="button"
                onClick={() => navigate(`/booking-confirm?bookingId=${booking.apiId}`)}
                className="px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-medium text-xs tracking-wider uppercase transition-all shadow-md cursor-pointer"
              >
                {t('payment.viewConfirmation', 'View Confirmation')}
              </button>
            </div>
          ) : showPaid ? (
            <motion.div
              className="p-6 rounded-[var(--radius-card)] bg-emerald-500/10 border border-emerald-500/30 space-y-3"
              {...scaleIn()}
              transition={transition(duration.button)}
            >
              <motion.div
                initial={{ opacity: 0, scale: reduced ? 1 : 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={transition(duration.button)}
              >
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              </motion.div>
              <p className="text-sm text-text">{t('payment.approved', 'Payment Approved')}</p>
              <Button
                variant="gold"
                onClick={() => navigate(`/booking-confirm?bookingId=${booking.apiId}`)}
              >
                {t('payment.viewConfirmation', 'View confirmation')}
              </Button>
            </motion.div>
          ) : paymentChannel === 'card' ? (
            <div className="space-y-4">
              {reservationHoldLabel && (
                <div
                  role="timer"
                  aria-label={`${t('payment.reservationHoldExpires', 'Room hold expires in')} ${reservationHoldLabel}`}
                  className={`inline-flex mx-auto px-3 py-1 rounded-full text-xs font-mono font-medium tracking-wide items-center gap-1.5 border ${
                    isTimerUrgent
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden />
                  <span>{reservationHoldLabel}</span>
                </div>
              )}
              <StripeCardCheckout
                key={booking.apiId}
                bookingApiId={booking.apiId}
                amount={displayAmount}
                currency={payCurrency}
                onPaid={handleCardPaid}
                onUseKhqr={switchToKhqr}
                redirectReturn={stripeRedirect}
                onRedirectHandled={clearStripeRedirect}
                t={t}
              />
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setIsCancelConfirmOpen(true)}
                  className="text-xs text-stone-500 hover:text-rose-400 transition-colors underline cursor-pointer"
                >
                  {t('payment.cancelPaymentLink', 'Cancel reservation & release room')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-center gap-2 py-2 text-xs text-stone-400">
                <span>
                  {t(
                    'payment.supportsAllBanks',
                    'Scan with any mobile banking app (ABA, ACLEDA, Wing, Canadia, Bakong...)'
                  )}
                </span>
              </div>

              <div className="relative max-w-sm mx-auto p-6 rounded-[var(--radius-card)] bg-gradient-to-b from-rose-950/30 via-surface to-surface border-2 border-red-500/40 shadow-xl space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-1.5 font-bold tracking-tight text-red-500 text-sm">
                    <span className="bg-red-600 text-white font-extrabold px-2 py-0.5 rounded text-xs">
                      KHQR
                    </span>
                    <span>BAKONG</span>
                  </div>
                  <div
                    role="timer"
                    aria-label={`${t('payment.qrExpiresIn', 'Payment expires in')} ${activeHoldCountdown}`}
                    className={`px-3 py-1 rounded-full text-xs font-mono font-medium tracking-wide flex items-center gap-1.5 border ${
                      isTimerUrgent
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/30 animate-pulse'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" aria-hidden />
                    <span>{activeHoldCountdown}</span>
                  </div>
                </div>

                {/*
                  The QR host stays mounted for every non-paid state so `qrHostRef` is always
                  attached; loading / error / expired states are overlays, not replacements.
                */}
                <div className="relative max-w-[260px] mx-auto">
                  <div
                    ref={khqr.qrHostRef}
                    className="relative aspect-square w-full bg-white p-4 rounded-xl shadow-inner flex items-center justify-center min-h-[232px]"
                    aria-live="polite"
                  />
                  {(isGenerating || isFailed || isExpired || khqr.phase === 'idle') && (
                    <div className="absolute inset-0 rounded-xl bg-surface/95 flex flex-col items-center justify-center gap-3 p-4 text-center">
                      {isGenerating || khqr.phase === 'idle' ? (
                        <>
                          <Loader2 className="w-8 h-8 animate-spin text-gold" aria-hidden />
                          <p className="text-sm text-muted">
                            {t('payment.generatingQr', 'Generating QR code…')}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-base font-serif font-semibold text-text">
                            {isFailed
                              ? t('payment.unableToShowQr', 'Unable to show QR code')
                              : t('payment.qrExpired', 'QR code expired')}
                          </p>
                          <p className="text-xs text-muted">
                            {khqr.error ||
                              t('payment.qrExpiredDesc', 'Generate a new code to try again.')}
                          </p>
                          <Button variant="gold" size="sm" type="button" onClick={khqr.generateQr}>
                            {t('payment.regenerateQr', 'Regenerate QR')}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {khqr.payment?.paymentId && (
                <p className="text-[10px] text-muted font-mono text-center -mt-2">
                  {t('payment.ref', 'Payment ref')}: #{khqr.payment.paymentId}
                </p>
              )}

              {!isFailed && !isExpired && !isGenerating && khqr.phase !== 'idle' && (
                <p className="text-xs text-muted flex items-center justify-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-gold animate-pulse" aria-hidden />
                  {khqr.phase === 'verifying'
                    ? t('payment.processing', 'Processing payment...')
                    : t('payment.waiting', 'Waiting for payment…')}
                </p>
              )}

              {khqr.phase === 'waiting' && khqr.error && (
                <p
                  role="alert"
                  className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2"
                >
                  {t(
                    'payment.bankUnreachable',
                    'We could not reach the bank just now. Retrying automatically…'
                  )}
                </p>
              )}

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => khqr.checkPaymentStatus?.()}
                  disabled={khqr.phase !== 'waiting'}
                  className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 disabled:cursor-not-allowed text-stone-950 font-medium text-xs tracking-wider uppercase transition-all shadow-lg shadow-amber-500/10 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {khqr.phase === 'verifying' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                      <span>{t('payment.checkingStatus', 'Checking with Bank...')}</span>
                    </>
                  ) : (
                    <span>{t('payment.checkStatusAction', "I've Paid — Check Status")}</span>
                  )}
                </button>
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setIsCancelConfirmOpen(true)}
                    className="text-xs text-stone-500 hover:text-rose-400 transition-colors underline cursor-pointer"
                  >
                    {t('payment.cancelPaymentLink', 'Cancel reservation & release room')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Same dialog and flow as cancelling the room at the booking step. */}
      <CancelRoomConfirmDialog
        isOpen={isCancelConfirmOpen}
        onClose={() => {
          if (!isCancelling) setIsCancelConfirmOpen(false);
        }}
        onConfirm={handleCancelPayment}
        rooms={cancelDialogRooms}
        room={cancelDialogRooms[0]}
        isMultiRemove={cancelDialogRooms.length > 1}
        isLastRoom
        hasPendingHold
        isSubmitting={isCancelling}
        titleOverride={t('payment.cancelConfirmTitle', 'Cancel Reservation Hold?')}
        subtitleOverride={t(
          'payment.cancelConfirmDesc',
          'Cancelling will release your reserved room immediately. If you have already scanned the QR code in your banking app, please do not cancel.'
        )}
        keepLabelOverride={t('common.keepReservation', 'Keep Reservation')}
        confirmLabelOverride={t('payment.confirmCancelAction', 'Yes, Release Room')}
        t={t}
      />
    </div>
  );
};
