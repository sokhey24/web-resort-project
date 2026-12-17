import React from 'react';
import { Link } from 'react-router-dom';
import { ConciergeBell, BedDouble } from 'lucide-react';
import { RoomCardGrid } from '../../room/RoomCard.jsx';
import { Button } from '../../ui/Button.jsx';
import { LuxuryDataLoader } from '../../common/LuxuryDataLoader.jsx';
import { useApp } from '../../../context/AppContext.jsx';
import { formatCurrency } from '../../../util/currency.js';
import { buildResponsiveImageProps } from '../../../util/media.js';

const BRANCH_ROOM_PAGE_SIZE = 4;

function roomCoverUrl(room) {
  return (
    room.featuredImage ||
    room.cover_image ||
    room.cover_image_url ||
    room.raw?.cover_image_url ||
    room.raw?.cover_image ||
    (Array.isArray(room.gallery) && room.gallery[0]) ||
    null
  );
}

function nightlyAmount(room) {
  return Number(
    room.pricePerNight ?? room.discounted_price_per_night ?? room.base_price ?? room.price ?? 0
  );
}

function BranchRoomRow({ room, currency, t, onReserveRoom }) {
  const cover = roomCoverUrl(room);
  const imageProps = cover
    ? buildResponsiveImageProps(cover, {
        defaultWidth: 440,
        sizes: '(max-width: 768px) 100vw, 220px',
      })
    : null;

  const typeLabel = room.type || room.room_type || room.raw?.room_type?.name || 'Room';
  const adults = room.capacity?.adults || room.raw?.room_type?.max_occupancy || 2;
  const sizeSqm = Number(room.sizeSqm ?? room.size_sqm ?? room.raw?.room_type?.size_sqm ?? 0);
  const bedCount = room.showTotalBed ?? room.total_beds ?? room.raw?.room_type?.bed_count ?? 1;
  const bedType = room.bedType || room.bed_type || room.raw?.room_type?.bed_type || 'Bed';
  const price = nightlyAmount(room);
  const roomPath = `/room/${room.id}`;

  return (
    <article className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5 py-5">
      <div className="w-full md:w-[220px] h-[160px] md:h-[135px] shrink-0 rounded-xl overflow-hidden relative group bg-slate-900">
        {cover && imageProps ? (
          <img
            {...imageProps}
            alt={room.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-muted px-3 text-center">
            {t('catalog.noImage', 'Image not provided')}
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 mb-1">
          {typeLabel}
        </span>
        <h3 className="text-lg font-semibold text-foreground hover:text-amber-500 transition line-clamp-1">
          <Link to={roomPath}>{room.name}</Link>
        </h3>
        {room.description ? (
          <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2">{room.description}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-1">
          <span>
            {t('rooms.sleeps', 'Sleeps')} {adults}
          </span>
          {sizeSqm > 0 ? <span>{sizeSqm}m²</span> : null}
          <span>
            {bedCount} {bedType}
          </span>
        </div>
      </div>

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
        <div className="flex items-center gap-2 w-full md:w-auto justify-end">
          <Link
            to={roomPath}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-accent text-foreground transition"
          >
            {t('common.view', 'View')}
          </Link>
          <button
            type="button"
            onClick={() => onReserveRoom(room)}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold transition shadow-sm"
          >
            {t('rooms.reserve', 'Reserve')}
          </button>
        </div>
      </div>
    </article>
  );
}

export function BranchAccommodations({
  branch,
  branchName,
  branchRooms,
  filteredRooms,
  onReserveRoom,
  onOpenConcierge,
  onResetFilters,
  roomsLoading = false,
}) {
  const { t, currency, toggleCurrency, localize } = useApp();

  const displayName = branch?.name || branchName || t('branch.mainBranch', 'Main Branch');
  const accommodationsTitle = t('branch.accommodationsAt', 'Accommodations at {name}', {
    name: displayName,
  });

  return (
    <section
      id="available-rooms"
      className="scroll-mt-36 space-y-6"
      aria-labelledby="available-rooms-heading"
    >
      <h2 id="available-rooms-heading" className="sr-only">
        {accommodationsTitle}
      </h2>

      <header className="relative">
        <button
          type="button"
          onClick={toggleCurrency}
          className="absolute right-0 top-0 z-10 text-xs font-medium px-3 py-1.5 rounded-full border border-border bg-surface text-gold hover:border-gold/40 transition-colors"
          aria-label={t('common.currency', 'Currency')}
        >
          {currency}
        </button>

        <div className="text-center px-12 sm:px-16">
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-center text-foreground">
            {accommodationsTitle}
          </h2>
          <p className="text-sm text-muted-foreground text-center max-w-xl mx-auto mt-2">
            {t(
              'branch.accommodationsSubtitleLuxury',
              'Discover comfort and bespoke luxury tailored to your retreat needs.'
            )}
          </p>
        </div>

        <div className="border-b border-border/40 my-6 sm:my-8" aria-hidden />
      </header>

      {roomsLoading ? (
        <LuxuryDataLoader
          variant="section"
          message={t('common.loadingRooms', 'Curating villa availability...')}
        />
      ) : branchRooms.length === 0 ? (
        <div className="p-10 rounded-[var(--radius-card)] bg-gradient-to-b from-surface to-bg border border-gold/20 text-center space-y-4">
          <ConciergeBell className="w-10 h-10 text-gold mx-auto" />
          <p className="text-base font-serif font-semibold text-text">
            {t('branches.conciergeModal.emptyTitle', 'No online inventory at this sanctuary')}
          </p>
          <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
            {t(
              'branches.conciergeModal.body',
              'No quarters are open for instant booking right now. Our concierge team can secure releases, connecting villas, and celebration itineraries on your behalf.'
            )}
          </p>
          <Button variant="gold" size="md" onClick={onOpenConcierge}>
            {t('branches.conciergeModal.cta', 'Message Concierge')}
          </Button>
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="p-8 rounded-[var(--radius-card)] bg-surface border border-border text-center space-y-3">
          <BedDouble className="w-8 h-8 text-gold/60 mx-auto" />
          <p className="text-sm font-medium text-text">
            {t('resorts.noRoomsFilterTitle', 'No quarters match your stay filters.')}
          </p>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {t(
              'resorts.noRoomsFilterDesc',
              'Adjust dates, guests, or room type above to see available accommodations.'
            )}
          </p>
          <Button variant="outline" size="sm" onClick={onResetFilters}>
            {t('resorts.resetRoomFilters', 'Show all room types')}
          </Button>
        </div>
      ) : (
        <RoomCardGrid
          rooms={filteredRooms}
          pageSize={BRANCH_ROOM_PAGE_SIZE}
          className="flex flex-col divide-y divide-border/40 border-y border-border/40"
          paginationClassName="pt-8"
          renderItem={(room) => {
            const item = localize ? localize(room) : room;
            return (
              <BranchRoomRow
                room={item}
                currency={currency}
                t={t}
                onReserveRoom={onReserveRoom}
              />
            );
          }}
        />
      )}
    </section>
  );
}