import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link, useSearchParams, useLocation } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { UnifiedPageLoader } from '../../components/common/UnifiedPageLoader.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useRoomDetail } from '../../hooks/useCatalog.js';
import { buildBookingPath, validateBookingStay } from '../../util/bookingSelection.js';
import { BOOKING_AUTH_GATE } from '../../util/customerAuthOptions.js';
import { normalizeRoomIds } from '../../util/roomIds.js';
import {
  addDaysToIso,
  getStandardDefaultStay,
  nightsBetweenLocalIso,
  sanitizeStayDates,
  shiftStayForCheckIn,
  todayLocalIso,
} from '../../util/dateUtils.js';
import { useBookingRoomActions } from '../../hooks/useBookingRoomActions.jsx';
import { FavoriteButton } from '../../components/catalog/FavoriteButton.jsx';
import { RoomRelated } from '../../related/RoomRelated.jsx';
import { RoomDetailGallery } from '../../components/room/RoomDetailGallery.jsx';
import { RoomDetailSpecs } from '../../components/room/RoomDetailSpecs.jsx';
import { RoomDetailEditorial } from '../../components/room/RoomDetailEditorial.jsx';
import { RoomDetailBookingCard } from '../../components/room/RoomDetailBookingCard.jsx';
import { RoomDetailReviews } from '../../components/room/RoomDetailReviews.jsx';
import { ROUTES } from '../../config/routes.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { useHashScroll } from '../../hooks/useHashScroll.js';
import { resolveActivityImage } from '../../util/media.js';

export const RoomDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  useHashScroll(['room-reviews']);
  const {
    bookingDraft,
    updateBookingDraft,
    addToast,
    t,
    localize,
    ensureCustomerAuthenticated,
  } = useApp();
  const { selectRoomForStay, branchDialog } = useBookingRoomActions();

  const routeRoomId = id ? String(id) : '';
  const {
    room: roomRaw,
    loading,
    isFetching,
    error,
    errorStatus,
    refetchRoom,
    isRoomReady,
    roomMatchesId,
  } = useRoomDetail(routeRoomId);
  const routerLocation = useLocation();
  const detailLoadingMessage = t(
    'rooms.loadingDetail',
    'Preparing your accommodation details...'
  );

  useEffect(() => {
    if (!routeRoomId) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [routeRoomId]);

  const roomDocumentMeta = useMemo(() => {
    if (!roomRaw) {
      return {
        title: t('rooms.pageTitle', 'Luxury Villas, Suites & Bungalows'),
        description: t(
          'rooms.pageSubtitle',
          'Unsurpassed craftsmanship, private infinity pools, and expansive vistas designed for undisturbed tranquility.'
        ),
        ogImage: undefined,
      };
    }
    const localized = localize ? localize(roomRaw) : roomRaw;
    const title = localized.name || localized.title || t('rooms.pageTitle');
    const rawDesc =
      localized.shortDescription || localized.description || localized.summary || '';
    const description =
      String(rawDesc).trim().slice(0, 200) ||
      t(
        'rooms.pageSubtitle',
        'Unsurpassed craftsmanship, private infinity pools, and expansive vistas designed for undisturbed tranquility.'
      );
    const cover = localized.featuredImage || localized.gallery?.[0];
    return {
      title,
      description,
      ogImage: resolveActivityImage(cover) || undefined,
    };
  }, [roomRaw, localize, t]);

  useDocumentMeta({
    title: roomDocumentMeta.title,
    description: roomDocumentMeta.description,
    canonicalPath: `${routerLocation.pathname}${routerLocation.search}`,
    ogImage: roomDocumentMeta.ogImage,
  });

  const urlCheckIn = searchParams.get('checkIn');
  const urlCheckOut = searchParams.get('checkOut');

  const initialStay = useMemo(() => {
    const todayIso = todayLocalIso();

    if (
      urlCheckIn &&
      urlCheckOut &&
      urlCheckOut > urlCheckIn &&
      urlCheckIn >= todayIso
    ) {
      return sanitizeStayDates({ checkIn: urlCheckIn, checkOut: urlCheckOut });
    }

    if (
      bookingDraft?.isCustomStay &&
      bookingDraft.checkIn &&
      bookingDraft.checkOut &&
      bookingDraft.checkIn >= todayIso &&
      bookingDraft.checkOut > bookingDraft.checkIn
    ) {
      return sanitizeStayDates({
        checkIn: bookingDraft.checkIn,
        checkOut: bookingDraft.checkOut,
      });
    }

    return getStandardDefaultStay(1);
  }, [
    urlCheckIn,
    urlCheckOut,
    bookingDraft?.isCustomStay,
    bookingDraft?.checkIn,
    bookingDraft?.checkOut,
  ]);

  const [checkIn, setCheckIn] = useState(initialStay.checkIn);
  const [checkOut, setCheckOut] = useState(initialStay.checkOut);
  const [guestsCount, setGuestsCount] = useState(bookingDraft.adults || 2);

  useEffect(() => {
    setCheckIn(initialStay.checkIn);
    setCheckOut(initialStay.checkOut);
  }, [initialStay.checkIn, initialStay.checkOut]);

  useEffect(() => {
    const draftIn = bookingDraft.checkIn ? String(bookingDraft.checkIn).slice(0, 10) : '';
    const draftOut = bookingDraft.checkOut ? String(bookingDraft.checkOut).slice(0, 10) : '';
    if (draftIn !== initialStay.checkIn || draftOut !== initialStay.checkOut) {
      const isCustomStay =
        Boolean(urlCheckIn && urlCheckOut) || Boolean(bookingDraft?.isCustomStay);
      updateBookingDraft({
        checkIn: initialStay.checkIn,
        checkOut: initialStay.checkOut,
        nights: initialStay.nights,
        isCustomStay,
      });
    }
  }, [
    initialStay.checkIn,
    initialStay.checkOut,
    initialStay.nights,
    urlCheckIn,
    urlCheckOut,
    bookingDraft?.isCustomStay,
    bookingDraft.checkIn,
    bookingDraft.checkOut,
    updateBookingDraft,
  ]);

  const handleCheckInChange = (value) => {
    const shifted = shiftStayForCheckIn(value, checkIn, checkOut);
    setCheckIn(shifted.checkIn);
    setCheckOut(shifted.checkOut);
    updateBookingDraft({
      checkIn: shifted.checkIn,
      checkOut: shifted.checkOut,
      nights: shifted.nights,
      isCustomStay: true,
    });
  };

  const handleCheckOutChange = (value) => {
    if (!value || value <= checkIn) return;
    const nights = nightsBetweenLocalIso(checkIn, value);
    setCheckOut(value);
    updateBookingDraft({
      checkIn,
      checkOut: value,
      nights,
      isCustomStay: true,
    });
  };

  const handleResetToOneNight = () => {
    const nextCheckOut = addDaysToIso(checkIn, 1);
    const onStandardCheckIn = checkIn === todayLocalIso();
    setCheckOut(nextCheckOut);
    updateBookingDraft({
      checkIn,
      checkOut: nextCheckOut,
      nights: 1,
      // Only treat as "system default" when the range is today → tomorrow.
      isCustomStay: !onStandardCheckIn,
    });
  };

  const belowNavPadding = {
    paddingTop: 'calc(var(--site-header-height, 68px) + 20px)',
  };

  const showDetailLoader =
    Boolean(routeRoomId) &&
    !error &&
    !roomMatchesId &&
    (loading || (isFetching && !roomRaw));

  if (showDetailLoader) {
    return <UnifiedPageLoader message={detailLoadingMessage} />;
  }

  if (error && errorStatus === 404) {
    return (
      <div
        className="w-full pb-page-safe max-w-3xl mx-auto px-4 transition-[padding] duration-200"
        style={belowNavPadding}
      >
        <ErrorState
          title={t('rooms.detailNotFoundTitle', 'Accommodation not found')}
          message={t(
            'rooms.detailNotFound',
            'This accommodation could not be found or is no longer available.'
          )}
        />
        <div className="text-center mt-6">
          <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.rooms)}>
            {t('rooms.backToRooms', 'Back to Accommodations')}
          </Button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="w-full pb-page-safe max-w-3xl mx-auto px-4 transition-[padding] duration-200"
        style={belowNavPadding}
      >
        <ErrorState
          title={t('rooms.detailErrorTitle', 'Room unavailable')}
          message={
            errorStatus && errorStatus < 500
              ? t(
                  'rooms.detailErrorBody',
                  'We could not retrieve details for this accommodation. Please try again.'
                )
              : error
          }
          onRetry={() => refetchRoom()}
          retryText={t('common.tryAgain', 'Try again')}
        />
        <div className="text-center mt-6">
          <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.rooms)}>
            {t('rooms.backToRooms', 'Back to Accommodations')}
          </Button>
        </div>
      </div>
    );
  }

  if (!isRoomReady || !roomRaw || !roomMatchesId) {
    return <UnifiedPageLoader message={detailLoadingMessage} />;
  }

  const room = localize ? localize(roomRaw) : roomRaw;
  const parentResort = room.resortSnapshot || { id: room.resortId, name: room.resortName };
  const branchName = room.resortName || parentResort.name;
  const branchHref = room.branchId
    ? ROUTES.branchDetail(room.branchId)
    : ROUTES.resortDetail(parentResort.id);

  const gallery = [room.featuredImage, ...(room.gallery || [])].filter(
    (url, idx, arr) => url && arr.indexOf(url) === idx
  );

  const existingRoomIds = normalizeRoomIds(bookingDraft);
  const roomAlreadySelected = existingRoomIds.includes(Number(room.id));
  const canAddToStay = existingRoomIds.length > 0 && !roomAlreadySelected;

  const handleReserve = () => {
    const validation = validateBookingStay({
      roomId: room.id,
      checkIn,
      checkOut,
      adults: guestsCount,
      t,
    });
    if (!validation.valid) {
      addToast(validation.message, 'error');
      return;
    }

    const bookingPath = buildBookingPath({
      roomIds: roomAlreadySelected ? existingRoomIds : [room.id],
      checkIn,
      checkOut,
      adults: guestsCount,
      children: bookingDraft.children,
      couponCode: bookingDraft.couponCode,
    });

    if (
      !ensureCustomerAuthenticated({
        ...BOOKING_AUTH_GATE,
        returnPath: bookingPath,
      })
    ) {
      return;
    }

    if (roomAlreadySelected) {
      addToast(t('booking.roomAlreadyInStay', 'This room is already in your stay.'), 'info');
      navigate(bookingPath);
      return;
    }

    selectRoomForStay({
      room: roomRaw,
      stay: { checkIn, checkOut, adults: guestsCount, children: bookingDraft.children },
      forceReplace: existingRoomIds.length === 0,
    });
  };

  const handleAddToStay = () => {
    const validation = validateBookingStay({
      roomIds: [...existingRoomIds, room.id],
      checkIn,
      checkOut,
      adults: guestsCount,
      t,
    });
    if (!validation.valid) {
      addToast(validation.message, 'error');
      return;
    }

    if (
      !ensureCustomerAuthenticated({
        ...BOOKING_AUTH_GATE,
        returnPath: ROUTES.booking,
      })
    ) {
      return;
    }

    selectRoomForStay({
      room: roomRaw,
      stay: { checkIn, checkOut, adults: guestsCount, children: bookingDraft.children },
      forceAppend: true,
      navigateTo: 'booking',
    });
  };

  return (
    <>
      {branchDialog}
    <div className="w-full pb-page-safe overflow-x-hidden">
      <header
        className="pb-8 sm:pb-10 bg-gradient-to-b from-bg-secondary to-bg border-b border-border transition-[padding] duration-200"
        style={belowNavPadding}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label={t('common.breadcrumb', 'Breadcrumb')} className="mb-6">
            <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <li>
                <Link
                  to={ROUTES.home}
                  className="inline-flex items-center gap-1 hover:text-gold transition-colors"
                >
                  <Home className="w-3.5 h-3.5" aria-hidden />
                  {t('nav.home', 'Home')}
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="w-3.5 h-3.5 text-border" />
              </li>
              <li>
                <Link to={ROUTES.rooms} className="hover:text-gold transition-colors">
                  {t('rooms.breadcrumbAccommodations', 'Accommodations')}
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="w-3.5 h-3.5 text-border" />
              </li>
              <li>
                <Link to={branchHref} className="hover:text-gold transition-colors line-clamp-1 max-w-[140px] sm:max-w-none">
                  {branchName}
                </Link>
              </li>
              <li aria-hidden>
                <ChevronRight className="w-3.5 h-3.5 text-border" />
              </li>
              <li className="text-text font-medium line-clamp-1 max-w-[160px] sm:max-w-xs" aria-current="page">
                {room.name}
              </li>
            </ol>
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-semibold tracking-[0.2em] uppercase text-gold bg-gold/10 px-3 py-1 rounded-full border border-gold/30 mb-3">
                {room.type}
              </span>
              <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-serif font-bold text-text tracking-tight leading-[1.1] text-balance">
                {room.name}
              </h1>
              <p className="text-sm text-muted mt-2 font-light">{branchName}</p>
            </div>

            <div className="shrink-0">
              <FavoriteButton kind="room" id={room.id} size="lg" />
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 lg:mt-10">
        <RoomDetailGallery gallery={gallery} roomName={room.name} />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-14 mt-10 lg:mt-14">
          <aside className="lg:col-span-1 order-1 lg:order-2 lg:row-start-1">
            <RoomDetailBookingCard
              room={room}
              checkIn={checkIn}
              checkOut={checkOut}
              guestsCount={guestsCount}
              onCheckInChange={handleCheckInChange}
              onCheckOutChange={handleCheckOutChange}
              onResetToOneNight={handleResetToOneNight}
              onGuestsChange={setGuestsCount}
              onReserve={handleReserve}
              onAddToStay={handleAddToStay}
              canAddToStay={canAddToStay}
              roomAlreadySelected={roomAlreadySelected}
              existingRoomIdsLength={existingRoomIds.length}
            />
          </aside>

          <div className="lg:col-span-2 order-2 lg:order-1 space-y-12 lg:space-y-14 min-w-0">
            <RoomDetailSpecs room={room} />
            <RoomDetailEditorial room={room} />
          </div>
        </div>
      </div>

      <RoomDetailReviews roomId={room.id} roomName={room.name} />

      <RoomRelated room={roomRaw} />
    </div>
    </>
  );
};
