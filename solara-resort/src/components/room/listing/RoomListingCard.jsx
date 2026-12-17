import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, BedDouble, Maximize2, Eye, CheckCircle2, MapPin } from 'lucide-react';
import { Button } from '../../ui/Button.jsx';
import { formatGuests } from '../../../util/formatters.js';
import { useApp } from '../../../context/AppContext.jsx';
import { buildBookingPath } from '../../../util/bookingSelection.js';
import { normalizeRoomIds } from '../../../util/roomIds.js';
import { useBookingRoomActions } from '../../../hooks/useBookingRoomActions.jsx';
import { CatalogNightlyPrice } from '../../catalog/CatalogNightlyPrice.jsx';
import { FavoriteButton } from '../../catalog/FavoriteButton.jsx';
import { BOOKING_AUTH_GATE } from '../../../util/customerAuthOptions.js';
import { catalogRoomTypeName } from '../../../util/mapBooking.js';
import { draftHasSelectedRooms } from '../../../util/bookingRoomWorkflow.js';

function formatBedLabel(item, t) {
  const bedType = item.bedType;
  if (bedType) {
    return bedType;
  }
  if (item.showTotalBed != null) {
    return `${item.showTotalBed} ${t('rooms.bed', 'bed')}`;
  }
  return null;
}

function resolveListingRoomType(item) {
  return catalogRoomTypeName(item);
}

/**
 * Agoda-inspired horizontal card — used only on `/rooms` (RoomsPage).
 */
export function RoomListingCard({
  room,
  reserveLabel,
  onReserve,
  stay,
  replaceMode = false,
  replacingRoomId = null,
}) {
  const navigate = useNavigate();
  const { currency, t, language, localize, bookingDraft, ensureCustomerAuthenticated } = useApp();
  const { selectRoomForStay, branchDialog, replacingRoomId: replacingRoomIdFromHook } =
    useBookingRoomActions();
  const item = localize ? localize(room) : room;
  const roomNumber =
    item.roomNumber ??
    item.raw?.room_number ??
    item.raw?.roomNumber ??
    '';
  const roomTypeLabel = resolveListingRoomType(item);
  const title =
    item.name ||
    (roomTypeLabel && roomNumber
      ? `${roomTypeLabel} · Room ${roomNumber}`
      : roomNumber
        ? `Room ${roomNumber}`
        : `#${item.id}`);
  const bedLabel = formatBedLabel(item, t);
  const guestTotal = item.capacity?.adults > 0 ? item.capacity.adults + (item.capacity.children || 0) : 0;
  const branchLabel =
    item.branchName ||
    item.raw?.branch?.name ||
    '';
  const showStayBadge =
    item.stayAvailable === true || item.stayAvailable === false;

  const existingIds = normalizeRoomIds(bookingDraft);
  const roomAlreadyInStay = existingIds.includes(Number(item.id));
  const activeReplaceId = replacingRoomId ?? replacingRoomIdFromHook;
  const isReplaceSelection = Boolean(
    replaceMode && activeReplaceId && existingIds.includes(Number(activeReplaceId))
  );

  const handleBookNow = () => {
    if (roomAlreadyInStay) {
      return;
    }
    if (onReserve) {
      onReserve(item);
      return;
    }

    const checkIn = stay?.checkIn ?? bookingDraft.checkIn;
    const checkOut = stay?.checkOut ?? bookingDraft.checkOut;
    const adults = stay?.adults ?? bookingDraft.adults;
    const children = stay?.children ?? bookingDraft.children;

    const isReplacing = isReplaceSelection;
    const nextIds =
      isReplacing
        ? existingIds
        : draftHasSelectedRooms(bookingDraft) && !existingIds.includes(Number(item.id))
          ? [...existingIds, Number(item.id)]
          : [Number(item.id)];

    const bookingPath = buildBookingPath({
      roomIds: nextIds.length ? nextIds : [Number(item.id)],
      checkIn,
      checkOut,
      adults,
      children,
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

    selectRoomForStay({
      room: item,
      stay: { checkIn, checkOut, adults, children },
    });
  };

  const selectLabel = roomAlreadyInStay
    ? t('booking.addedToStayShort', 'Added to Stay')
    : isReplaceSelection
      ? t('booking.selectReplacement', 'Select as Replacement')
      : reserveLabel || t('rooms.reserveRoom', 'Reserve Room');

  const reserveButtonClass = isReplaceSelection
    ? 'w-full !bg-amber-500 !text-slate-950 hover:!bg-amber-600 border border-amber-600/40'
    : 'w-full';

  return (
    <>
      {branchDialog}
    <article className="group flex flex-col md:flex-row bg-surface border border-border hover:border-gold/35 rounded-[var(--radius-card)] overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 w-full">
      <div className="relative w-full md:w-[17.5rem] lg:w-[19rem] shrink-0 aspect-[16/10] md:aspect-auto md:min-h-[13.75rem] bg-slate-900">
        {item.featuredImage ? (
          <img
            src={item.featuredImage}
            alt={title}
            className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-700 ease-out"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-[11px] text-muted px-4 text-center">
            {t('catalog.noImage', 'Image not provided')}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-slate-950/20" />

        {roomTypeLabel ? (
          <span className="absolute top-3 left-3 max-w-[85%] bg-slate-950/85 backdrop-blur-md text-gold-light border border-gold/30 text-[10px] font-semibold tracking-widest uppercase px-2.5 py-1 rounded truncate">
            {roomTypeLabel}
          </span>
        ) : null}

        <div className="absolute top-3 right-3 z-10">
          <FavoriteButton kind="room" id={item.id} size="sm" />
        </div>
      </div>

      <div className="flex flex-1 flex-col lg:flex-row min-w-0">
        <div className="flex-1 p-4 sm:p-5 min-w-0 flex flex-col">
          <div className="flex flex-wrap items-start gap-2 mb-1">
            <h3 className="text-lg sm:text-xl font-serif font-bold text-text group-hover:text-gold transition-colors tracking-tight">
              <Link to={`/room/${item.id}`} className="hover:underline underline-offset-2">
                {title}
              </Link>
            </h3>
            {showStayBadge ? (
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded border ${
                  item.stayAvailable
                    ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
                    : 'text-amber-200/90 bg-amber-500/10 border-amber-500/25'
                }`}
              >
                {item.stayAvailable
                  ? t('rooms.availableForDates', 'Available for your dates')
                  : t('rooms.limitedForDates', 'May be unavailable for your dates')}
              </span>
            ) : null}
          </div>

          {branchLabel ? (
            <p className="text-[11px] text-muted flex items-center gap-1 mb-2 truncate">
              <MapPin className="w-3 h-3 text-gold shrink-0" aria-hidden />
              <span>
                {t('rooms.branchLocation', 'Location')}:{' '}
                <span className="text-text-secondary font-medium">{branchLabel}</span>
              </span>
            </p>
          ) : null}

          {item.description ? (
            <p className="text-xs text-text-secondary line-clamp-2 leading-relaxed mb-3">{item.description}</p>
          ) : null}

          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-text-secondary mt-auto pt-3 border-t border-border/60">
            {roomTypeLabel ? (
              <li className="flex items-center gap-1.5 min-w-0">
                <span className="text-muted shrink-0">{t('rooms.roomTypeLabel', 'Room Type')}:</span>
                <span className="font-medium text-text truncate">{roomTypeLabel}</span>
              </li>
            ) : null}
            {bedLabel ? (
              <li className="flex items-center gap-1.5">
                <BedDouble className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                <span className="truncate">{bedLabel}</span>
              </li>
            ) : null}
            {guestTotal > 0 ? (
              <li className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                <span>
                  {t('rooms.upTo', 'Up to')} {formatGuests(guestTotal, language)}
                </span>
              </li>
            ) : null}
            {item.sizeSqm > 0 ? (
              <li className="flex items-center gap-1.5">
                <Maximize2 className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                <span>
                  {item.sizeSqm} m²
                </span>
              </li>
            ) : null}
            {item.view ? (
              <li className="flex items-center gap-1.5 min-w-0">
                <Eye className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                <span className="truncate">{item.view}</span>
              </li>
            ) : null}
          </ul>

          {(item.amenities || []).length > 0 ? (
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
              {(item.amenities || []).slice(0, 3).map((amenity) => (
                <span key={amenity} className="inline-flex items-center gap-1 text-[11px] text-muted">
                  <CheckCircle2 className="w-3 h-3 text-gold/75 shrink-0" aria-hidden />
                  {amenity}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="shrink-0 p-4 sm:p-5 md:p-5 border-t md:border-t-0 md:border-l border-border bg-surface-hover/30 flex flex-row md:flex-col items-center md:items-stretch justify-between md:justify-between gap-4 md:w-[11.5rem] lg:w-[12.5rem]">
          <div className="min-w-0 flex-1 md:flex-none">
            <CatalogNightlyPrice
              salePrice={item.pricePerNight}
              listPrice={item.listPricePerNight}
              discountPercent={item.discountPercent}
              currency={currency}
              size="sm"
              align="end"
            />
            {item.pricePerNight > 0 ? (
              <p className="text-[10px] text-muted mt-1 text-right hidden md:block">
                {t('rooms.listedRate', 'Listed nightly rate — final price confirmed at booking')}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 w-full max-w-[10rem] md:max-w-none shrink-0">
            <Button variant="ghost" size="sm" className="w-full" onClick={() => navigate(`/room/${item.id}`)}>
              {t('common.details', 'View Details')}
            </Button>
            <Button
              variant="gold"
              size="sm"
              className={reserveButtonClass}
              disabled={roomAlreadyInStay}
              onClick={handleBookNow}
            >
              {selectLabel}
            </Button>
          </div>
        </div>
      </div>
    </article>
    </>
  );
}
