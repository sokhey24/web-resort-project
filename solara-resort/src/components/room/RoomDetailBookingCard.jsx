import React from 'react';
import { CalendarRange, Moon, ShieldCheck } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { CatalogNightlyPrice } from '../catalog/CatalogNightlyPrice.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { addDaysToIso, nightsBetweenLocalIso, todayLocalIso } from '../../util/dateUtils.js';

export function RoomDetailBookingCard({
  room,
  checkIn,
  checkOut,
  guestsCount,
  onCheckInChange,
  onCheckOutChange,
  onResetToOneNight,
  onGuestsChange,
  onReserve,
  onAddToStay,
  canAddToStay,
  roomAlreadySelected,
  existingRoomIdsLength,
}) {
  const { currency, t, language } = useApp();
  const nights = nightsBetweenLocalIso(checkIn, checkOut);

  const reserveLabel =
    roomAlreadySelected && existingRoomIdsLength === 1
      ? t('rooms.continueBooking', 'Continue booking')
      : t('rooms.reserveRoom', 'Reserve This Accommodation');

  return (
    <div className="sticky top-24 lg:top-28 bg-surface/95 backdrop-blur-sm border border-gold/25 p-6 sm:p-7 rounded-[var(--radius-card)] shadow-2xl shadow-black/30 space-y-6 ring-1 ring-white/5">
      <div className="flex items-start justify-between gap-3 pb-5 border-b border-border/80">
        <div className="min-w-0 flex-1">
          <span className="text-[10px] uppercase tracking-[0.2em] text-gold font-semibold block mb-2">
            {t('rooms.reserveYourStay', 'Reserve Your Stay')}
          </span>
          <span className="text-xs text-muted block mb-1">{t('rooms.directRate', 'Direct Rate')}</span>
          <CatalogNightlyPrice
            salePrice={room.pricePerNight}
            listPrice={room.listPricePerNight}
            discountPercent={room.discountPercent}
            currency={currency}
            size="lg"
          />
          {room.pricePerNight > 0 && (
            <p className="text-[10px] text-muted mt-2 leading-relaxed">
              {t('rooms.listedRate', 'Listed nightly rate — final price confirmed at booking')}
            </p>
          )}
        </div>
        {room.operationalStatus && (
          <span className="text-[11px] text-gold font-medium bg-gold/10 px-2.5 py-1 rounded-full border border-gold/30 capitalize shrink-0">
            {room.operationalStatus}
          </span>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs text-muted">
          <CalendarRange className="w-4 h-4 text-gold shrink-0" />
          <span>{t('search.datesAndGuests', 'Dates & guests')}</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="room-detail-check-in"
              className="text-[10px] uppercase tracking-wider text-muted font-medium block"
            >
              {t('search.checkIn', 'Check-In')}
            </label>
            <input
              id="room-detail-check-in"
              type="date"
              value={checkIn}
              min={todayLocalIso()}
              onChange={(e) => onCheckInChange(e.target.value)}
              className="w-full min-h-[44px] bg-bg border border-border text-text rounded-[var(--radius-input)] px-3 py-2.5 text-sm focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold/30"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="room-detail-check-out"
              className="text-[10px] uppercase tracking-wider text-muted font-medium block"
            >
              {t('search.checkOut', 'Check-Out')}
            </label>
            <input
              id="room-detail-check-out"
              type="date"
              value={checkOut}
              min={checkIn ? addDaysToIso(checkIn, 1) : todayLocalIso()}
              onChange={(e) => onCheckOutChange(e.target.value)}
              className="w-full min-h-[44px] bg-bg border border-border text-text rounded-[var(--radius-input)] px-3 py-2.5 text-sm focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold/30"
            />
          </div>
        </div>

        {nights > 0 && (
          <div
            className="flex items-center justify-between gap-2 text-xs font-medium text-amber-600 dark:text-amber-400 mt-2"
            aria-live="polite"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden />
              <span>
                {nights === 1
                  ? language === 'km'
                    ? 'យប់ (1 Night)'
                    : '1 night'
                  : language === 'km'
                    ? `${nights} យប់ (${nights} Nights)`
                    : `${nights} nights`}
              </span>
            </div>
            {nights > 1 && onResetToOneNight ? (
              <button
                type="button"
                onClick={onResetToOneNight}
                className="text-[11px] underline text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 transition-colors shrink-0 text-right"
              >
                {language === 'km'
                  ? 'កំណត់ត្រឹម ១ យប់ (Reset to 1 night)'
                  : 'Reset to 1 night'}
              </button>
            ) : null}
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="room-detail-guests"
            className="text-[10px] uppercase tracking-wider text-muted font-medium block"
          >
            {t('search.guestsRooms', 'Guests')}
          </label>
          <select
            id="room-detail-guests"
            value={guestsCount}
            onChange={(e) => onGuestsChange(Number(e.target.value))}
            className="w-full min-h-[44px] bg-bg border border-border text-text rounded-[var(--radius-input)] px-3 py-2.5 text-sm focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold/30 cursor-pointer"
          >
            <option value={1}>1 {t('search.guest', 'Guest')}</option>
            <option value={2}>2 {t('search.guests', 'Guests')}</option>
            <option value={3}>3 {t('search.guests', 'Guests')}</option>
            <option value={4}>4 {t('search.guests', 'Guests')}</option>
          </select>
        </div>
      </div>

      <div className="flex items-start gap-2.5 p-3.5 rounded-[var(--radius-button)] bg-bg/50 border border-border/70 text-[11px] text-muted leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-gold shrink-0 mt-0.5" />
        <p>
          {language === 'km'
            ? 'តម្លៃសរុប ពន្ធ និងភាពអាចប្រើបាននឹងត្រូវបានបញ្ជាក់នៅពេលអ្នកបន្តទៅការកក់។'
            : 'Taxes, fees, and final availability are confirmed when you continue to booking (authoritative quote).'}
        </p>
      </div>

      <div className="space-y-3 pt-1">
        {canAddToStay && (
          <Button
            variant="outline"
            size="lg"
            className="w-full min-h-[48px] border-border hover:border-gold/40"
            onClick={onAddToStay}
          >
            {t('booking.addAnotherRoom', 'Add to current stay')}
          </Button>
        )}
        <Button
          variant="gold"
          size="lg"
          className="w-full min-h-[52px] text-sm font-semibold tracking-wide shadow-lg shadow-gold/15 hover:shadow-gold/25 hover:brightness-105 focus-visible:ring-2 focus-visible:ring-gold/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface transition-all"
          onClick={onReserve}
        >
          {reserveLabel}
        </Button>
      </div>
    </div>
  );
}
