import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pagination } from '../components/common/Pagination.jsx';
import { useRoomsList } from '../hooks/useCatalog.js';
import { useBookingRoomActions } from '../hooks/useBookingRoomActions.jsx';
import { useApp } from '../context/AppContext.jsx';
import { paginateItems } from '../util/paginateList.js';
import { buildBookingPath } from '../util/bookingSelection.js';
import { normalizeRoomIds } from '../util/roomIds.js';
import { draftHasSelectedRooms } from '../util/bookingRoomWorkflow.js';
import { BOOKING_AUTH_GATE } from '../util/customerAuthOptions.js';
import { formatCurrency } from '../util/currency.js';
import { buildResponsiveImageProps } from '../util/media.js';

const PAGE_SIZE = 4;

function roomCoverUrl(item) {
  return (
    item.featuredImage ||
    item.cover_image ||
    item.cover_image_url ||
    item.raw?.cover_image_url ||
    item.raw?.cover_image ||
    (Array.isArray(item.gallery) && item.gallery[0]) ||
    null
  );
}

function nightlyAmount(item) {
  const sale = Number(item.pricePerNight ?? item.discounted_price_per_night ?? item.base_price ?? item.price ?? 0);
  return sale > 0 ? sale : 0;
}

function RoomRelatedRow({ item, onReserve, currency, t }) {
  const cover = roomCoverUrl(item);
  const imageProps = cover
    ? buildResponsiveImageProps(cover, {
        defaultWidth: 440,
        sizes: '(max-width: 768px) 100vw, 220px',
      })
    : null;

  const typeLabel = item.type || item.room_type || item.raw?.room_type?.name || 'Room';
  const adults = item.capacity?.adults || item.raw?.room_type?.max_occupancy || 2;
  const sizeSqm = Number(item.sizeSqm ?? item.size_sqm ?? item.raw?.room_type?.size_sqm ?? 0);
  const bedCount = item.showTotalBed ?? item.total_beds ?? item.raw?.room_type?.bed_count ?? 1;
  const bedType = item.bedType || item.bed_type || item.raw?.room_type?.bed_type || 'Bed';
  const price = nightlyAmount(item);
  const roomPath = `/room/${item.id}`;

  return (
    <article className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5 py-5">
      <div className="w-full md:w-[220px] h-[160px] md:h-[135px] shrink-0 rounded-xl overflow-hidden relative group bg-slate-900">
        {cover && imageProps ? (
          <img
            {...imageProps}
            alt={item.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-muted px-3 text-center">
            {t('catalog.noImage', 'Image not provided')}
          </div>
        )}
      </div>

      <ul className="flex-1 min-w-0 space-y-1.5 list-none p-0 m-0">
        <li>
          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 mb-1">
            {typeLabel}
          </span>
        </li>
        <li>
          <h3 className="text-lg font-semibold text-foreground hover:text-amber-500 transition line-clamp-1">
            <Link to={roomPath}>{item.name}</Link>
          </h3>
        </li>
        {item.description ? (
          <li>
            <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2">{item.description}</p>
          </li>
        ) : null}
        <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground pt-1">
          <span>
            {t('rooms.sleeps', 'Sleeps')} {adults}
          </span>
          {sizeSqm > 0 ? <span>{sizeSqm}m²</span> : null}
          <span>
            {bedCount} {bedType}
          </span>
        </li>
      </ul>

      <div className="w-full md:w-auto md:min-w-[170px] flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-3 shrink-0">
        <div className="text-left md:text-right">
          <div className="text-xl font-bold text-foreground">
            {price > 0
              ? formatCurrency(price, currency)
              : t('catalog.ratesOnRequest', 'Rates on request')}
          </div>
          {price > 0 ? (
            <div className="text-xs text-muted-foreground">{t('catalog.perNight', 'per night')}</div>
          ) : null}
          <Link to={roomPath} className="text-xs text-amber-500 hover:underline mt-0.5 block">
            {t('rooms.availableOnYourDates', 'Available on your dates')}
          </Link>
        </div>
        <div className="flex flex-row gap-2 w-full md:w-auto justify-end">
          <Link
            to={roomPath}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-accent text-foreground transition"
          >
            {t('common.view', 'View')}
          </Link>
          <button
            type="button"
            onClick={() => onReserve(item)}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold transition shadow-sm"
          >
            {t('rooms.reserve', 'Reserve')}
          </button>
        </div>
      </div>
    </article>
  );
}

export function RoomRelated({ room }) {
  const { t, localize, bookingDraft, ensureCustomerAuthenticated, currency } = useApp();
  const { selectRoomForStay, branchDialog } = useBookingRoomActions();

  const roomId = room?.id;
  const branchId = room?.branchId ?? room?.raw?.branch_id ?? null;
  const resortId = room?.resortId ?? room?.resortSnapshot?.id ?? room?.raw?.resort_id ?? null;
  const [page, setPage] = useState(1);

  const relatedListParams = useMemo(() => {
    if (branchId) {
      return { branch_id: Number(branchId), per_page: 50 };
    }
    if (resortId) {
      return { resort_id: Number(resortId), per_page: 50 };
    }
    return null;
  }, [branchId, resortId]);

  const { rooms, loading } = useRoomsList(relatedListParams ?? {}, {
    enabled: Boolean(roomId && relatedListParams),
  });

  const relatedAll = useMemo(() => {
    if (!roomId) return [];
    return rooms.filter((item) => String(item.id) !== String(roomId));
  }, [rooms, roomId]);

  useEffect(() => {
    setPage(1);
  }, [roomId, resortId]);

  const pagination = useMemo(
    () => paginateItems(relatedAll, page, PAGE_SIZE),
    [relatedAll, page]
  );

  useEffect(() => {
    if (page > pagination.totalPages) {
      setPage(pagination.totalPages);
    }
  }, [page, pagination.totalPages]);

  const handleReserve = useCallback(
    (item) => {
      const localized = localize ? localize(item) : item;
      const checkIn = bookingDraft.checkIn;
      const checkOut = bookingDraft.checkOut;
      const adults = bookingDraft.adults;
      const children = bookingDraft.children;

      const existingIds = normalizeRoomIds(bookingDraft);
      const nextIds =
        draftHasSelectedRooms(bookingDraft) && !existingIds.includes(Number(localized.id))
          ? [...existingIds, Number(localized.id)]
          : [Number(localized.id)];

      const bookingPath = buildBookingPath({
        roomIds: nextIds,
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
        room: localized,
        stay: { checkIn, checkOut, adults, children },
      });
    },
    [bookingDraft, ensureCustomerAuthenticated, localize, selectRoomForStay]
  );

  if (!roomId || (!loading && relatedAll.length === 0)) {
    return null;
  }

  return (
    <section
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-20 pt-14 overflow-x-hidden"
      aria-labelledby="room-related-heading"
    >
      {branchDialog}

      <header className="text-center mb-6 sm:mb-8">
        <h2 id="room-related-heading" className="text-2xl sm:text-3xl font-serif font-bold text-center text-foreground">
          Relate Rooms
        </h2>
        <p className="max-w-xl mx-auto text-center text-sm text-muted-foreground mt-2">
          Explore other fine accommodations available at this location.
        </p>
        <div className="border-b border-border/40 my-6 sm:my-8" aria-hidden />
      </header>

      {loading ? (
        <p className="text-sm text-muted py-8 text-center">{t('common.loading', 'Loading…')}</p>
      ) : (
        <>
          <div className="flex flex-col divide-y divide-border/40 border-y border-border/40">
            {pagination.items.map((item) => {
              const localized = localize ? localize(item) : item;
              return (
                <RoomRelatedRow
                  key={item.id}
                  item={localized}
                  onReserve={handleReserve}
                  currency={currency}
                  t={t}
                />
              );
            })}
          </div>
          {pagination.showPagination && (
            <Pagination
              className="pt-10 border-t border-border/60 mt-10"
              page={pagination.page}
              totalPages={pagination.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </section>
  );
}

export default RoomRelated;