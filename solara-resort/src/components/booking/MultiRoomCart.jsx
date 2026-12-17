import React from 'react';
import { Link } from 'react-router-dom';
import { Plus, MapPin, RefreshCw, Users, BedDouble, Maximize2, Building, Trash2 } from 'lucide-react';
import { formatCurrency } from '../../util/currency.js';
import { resolveCartRoomBranchName, resolveDisplayRoomType } from '../../util/mapBooking.js';

export function MultiRoomCart({
  selections = [],
  roomLines = [],
  currency,
  onRemove,
  onChangeRoom,
  onAddRooms,
  onClearAll,
  t,
  language,
  defaultBranchName = '',
  adults,
  children,
  addRoomsPath = '/rooms',
}) {
  if (!selections.length) return null;

  const lineByRoomId = new Map(
    (roomLines || []).map((line) => [Number(line.room_id ?? line.id), line])
  );

  const guestLabel =
    adults != null
      ? `${adults} ${adults === 1 ? t('search.adult', 'Adult') : t('search.adults', 'Adults')}${
          children > 0
            ? ` · ${children} ${
                children === 1 ? t('search.child', 'Child') : t('search.children', 'Children')
              }`
            : ''
        }`
      : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          {t('booking.yourRooms', 'Rooms in this stay')} ({selections.length})
        </span>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 shrink-0">
          <Link
            to={addRoomsPath}
            onClick={() => {
              if (onAddRooms) onAddRooms();
            }}
            className="text-xs text-gold hover:underline inline-flex items-center gap-1.5 font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden />
            <span>{t('booking.addAnotherRoom', 'Add another room')}</span>
          </Link>
          {selections.length >= 2 && onClearAll ? (
            <>
              <span className="text-border text-xs select-none" aria-hidden>
                ·
              </span>
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs text-muted hover:text-rose-400 hover:underline inline-flex items-center gap-1 font-medium transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                <span>{t('booking.clearAllRooms', 'Clear all rooms')}</span>
              </button>
            </>
          ) : null}
        </div>
      </div>
      <ul className="space-y-2">
        {selections.map((room) => {
          const line = lineByRoomId.get(Number(room.id));
          const roomTypeLabel = resolveDisplayRoomType(room, line);
          const roomNumber = String(
            line?.room_number ??
              line?.roomNumber ??
              room?.roomNumber ??
              room?.raw?.room_number ??
              room?.raw?.roomNumber ??
              ''
          ).trim();
          const typeTextLine =
            !roomTypeLabel &&
            String(room.type || '').trim() &&
            String(room.type).trim().toLowerCase() !== 'room'
              ? String(room.type).trim()
              : '';
          const branchLabel = resolveCartRoomBranchName(room, line, defaultBranchName);
          const subtotal = line
            ? Number(line.gross_subtotal ?? line.subtotal ?? 0)
            : null;
          const bedType =
            line?.bed_type ??
            line?.bedType ??
            room?.bedType ??
            room?.raw?.room_type?.bed_type ??
            '';
          const sizeSqm =
            line?.size_sqm ??
            line?.sizeSqm ??
            room?.sizeSqm ??
            room?.raw?.room_type?.size_sqm ??
            0;
          return (
            <li
              key={room.id}
              className="group flex flex-col sm:flex-row bg-surface border border-border hover:border-gold/35 rounded-[var(--radius-card)] overflow-hidden transition-all duration-300 shadow-sm"
            >
              {room.image ? (
                <div className="w-full sm:w-48 md:w-56 lg:w-60 aspect-[16/10] shrink-0 overflow-hidden bg-bg relative">
                  <img
                    src={room.image}
                    alt={room.name || roomTypeLabel || 'Room preview'}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
              ) : (
                <div className="w-full sm:w-48 md:w-56 lg:w-60 aspect-[16/10] shrink-0 bg-surface-hover flex items-center justify-center text-muted">
                  <Building className="w-8 h-8 opacity-40" aria-hidden />
                </div>
              )}

              <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between text-left min-w-0">
                <div>
                  <div className="flex items-start justify-between gap-3 mb-1.5">
                    {roomTypeLabel ? (
                      <span className="inline-flex items-center text-[10px] font-semibold uppercase tracking-wider text-gold bg-gold/15 border border-gold/30 rounded px-2.5 py-0.5 max-w-full break-words line-clamp-1">
                        {roomTypeLabel}
                      </span>
                    ) : (
                      <span />
                    )}

                    {subtotal != null && (
                      <div className="text-right shrink-0">
                        <span className="text-[10px] uppercase text-muted block">
                          {t('booking.roomSubtotal', 'Subtotal')}
                        </span>
                        <span className="text-sm font-semibold text-gold">
                          {formatCurrency(subtotal, currency)}
                        </span>
                      </div>
                    )}
                  </div>

                  {room.name ? (
                    <h3 className="text-base sm:text-lg font-serif font-bold text-text truncate">
                      {room.name}
                    </h3>
                  ) : null}

                  {roomNumber ? (
                    <p className="text-xs text-text-secondary truncate mt-0.5">
                      Room - {roomNumber}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted mt-2.5 pt-2 border-t border-border/60">
                    {branchLabel ? (
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                        <span className="text-text-secondary">{branchLabel}</span>
                      </span>
                    ) : null}

                    {guestLabel ? (
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                        <span>{guestLabel}</span>
                      </span>
                    ) : null}

                    {bedType ? (
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                        <span>{bedType}</span>
                      </span>
                    ) : null}

                    {Number(sizeSqm) > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <Maximize2 className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                        <span>{Number(sizeSqm)} m²</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 mt-3 border-t border-border/60">
                  <div>
                    {onChangeRoom ? (
                      <button
                        type="button"
                        onClick={() => onChangeRoom(room.id)}
                        className="text-xs text-gold hover:text-gold-hover hover:underline inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden />
                        <span>{t('booking.changeRoom', 'Change Room')}</span>
                      </button>
                    ) : null}
                  </div>

                  {onRemove ? (
                    <button
                      type="button"
                      onClick={() => onRemove(room.id)}
                      className="text-xs font-medium px-3 py-1.5 rounded-[var(--radius-button)] border border-border text-muted hover:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      <span>{t('booking.cancelRoom', 'Cancel room')}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
