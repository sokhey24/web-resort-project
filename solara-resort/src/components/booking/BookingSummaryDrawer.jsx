import React, { useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Spinner } from '../common/Spinner.jsx';
import { formatCurrency } from '../../util/currency.js';
import { getApiErrorMessage, localizeApiMessage } from '../../services/api/errors.js';
import { formatNights } from '../../util/formatters.js';
import { formatPercentSuffix } from '../../util/formatPercentSuffix.js';

export function BookingSummaryDrawer({
  t,
  language = 'en',
  currency,
  quote,
  quoteLoading,
  bookingDraft,
  updateBookingDraft,
  validateCustomerCoupon,
  addToast,
  refetchQuote,
  displayRoomName,
  displayResortName,
  selectionByRoomId,
  resolveDisplayRoomType,
  formatRoomTypeAndNumber,
}) {
  const [promoInput, setPromoInput] = useState(bookingDraft.couponCode || '');
  const [promoApplying, setPromoApplying] = useState(false);
  const [promoError, setPromoError] = useState('');

  const applyRoomPromo = useCallback(async () => {
    const code = promoInput.trim();
    if (!code) {
      updateBookingDraft({ couponCode: '' });
      setPromoError('');
      refetchQuote?.();
      return;
    }

    // Server-quoted discounted subtotal; the client never derives it.
    const amount = quote?.discountedSubtotal ?? null;

    if (amount == null) {
      setPromoError(t('booking.promoNeedQuote', 'Wait for your stay total before applying a code.'));
      return;
    }

    setPromoApplying(true);
    setPromoError('');
    try {
      await validateCustomerCoupon({
        code,
        scope: 'rooms',
        branch_id: bookingDraft.branchId || quote?.branchId || undefined,
        amount,
      });
      updateBookingDraft({ couponCode: code });
      addToast?.(t('booking.promoApplied', 'Promo code applied.'), 'success');
      await refetchQuote?.();
    } catch (err) {
      const message =
        localizeApiMessage(err?.response?.data?.errors?.coupon_code?.[0], t) ||
        getApiErrorMessage(err, t('booking.promoInvalid', 'This promo code cannot be applied.'), t);
      setPromoError(message);
      updateBookingDraft({ couponCode: '' });
    } finally {
      setPromoApplying(false);
    }
  }, [
    promoInput,
    quote,
    bookingDraft.branchId,
    validateCustomerCoupon,
    updateBookingDraft,
    refetchQuote,
    addToast,
    t,
  ]);

  const summaryLines = quote
    ? [
        {
          label: t('booking.roomStay', 'Room & stay'),
          value: quote.roomStayTotal > 0 ? quote.roomStayTotal : quote.subtotal,
        },
        { label: t('booking.subtotal', 'Subtotal'), value: quote.subtotal },
        ...(quote.roomDiscount > 0
          ? [{ label: t('booking.roomDiscount', 'Room discount'), value: -quote.roomDiscount }]
          : []),
        ...(quote.couponDiscount > 0
          ? [
              {
                label: t('booking.promoLine', 'Promo [{code}]').replace(
                  '{code}',
                  quote.couponCode || bookingDraft.couponCode || 'CODE'
                ),
                value: -quote.couponDiscount,
                highlight: true,
              },
            ]
          : []),
        ...(quote.discount > 0 && quote.couponDiscount <= 0
          ? [{ label: t('booking.discount', 'Discount'), value: -quote.discount }]
          : []),
        {
          label: `${t('booking.serviceFee', 'Resort Service Fee')}${formatPercentSuffix(quote.serviceChargeRate)}`,
          value: quote.serviceCharge,
        },
        {
          label: `${t('booking.tax', 'Government Tax & Levies')}${formatPercentSuffix(quote.taxRate)}`,
          value: quote.tax,
        },
      ]
    : [];

  return (
    <div className="sticky top-28 bg-surface border border-border p-6 rounded-[var(--radius-card)] shadow-xl space-y-6 text-left">
      <span className="text-xs uppercase tracking-wider text-gold font-semibold block pb-2 border-b border-border">
        {t('booking.summaryTitle', 'Reservation Summary')}
      </span>

      <div className="space-y-3 text-xs">
        <div>
          <span className="font-serif font-bold text-sm text-text block">{displayRoomName}</span>
          <span className="text-muted block">{displayResortName}</span>
        </div>

        <div className="grid grid-cols-2 gap-2 p-3 rounded bg-bg border border-border/80">
          <div>
            <span className="text-[10px] uppercase text-muted block">{t('common.date', 'Dates')}</span>
            <span className="font-medium text-text">
              {bookingDraft.checkIn} {t('common.dateRangeTo', 'to')} {bookingDraft.checkOut}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted block">
              {t('activities.duration', 'Duration')}
            </span>
            <span className="font-medium text-text">
              {quote?.nights != null ? formatNights(quote.nights, language) : '—'}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] uppercase text-muted font-medium block">
            {t('booking.promoCode', 'Promo / coupon code')}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value)}
              placeholder={t('booking.promoPlaceholder', 'Optional')}
              className="flex-1 bg-surface border border-border text-text rounded p-2 focus:outline-none focus:border-gold text-sm"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={applyRoomPromo}
              disabled={promoApplying}
              className="shrink-0 px-3 py-2 text-xs font-semibold uppercase tracking-wide border border-gold/50 text-gold rounded hover:bg-gold/10 disabled:opacity-60 cursor-pointer"
            >
              {promoApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : t('common.apply', 'Apply')}
            </button>
          </div>
          {promoError ? <p className="text-[11px] text-red-400">{promoError}</p> : null}
        </div>

        {!quote && quoteLoading ? (
          <span className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm">
            <Spinner
              iconOnly
              iconClassName="w-4 h-4 text-amber-600 dark:text-amber-400"
              label={t('booking.calculatingQuote', 'Updating rate...')}
            />
            {t('booking.calculatingQuote', 'Updating rate...')}
          </span>
        ) : null}

        {quote && quote.roomLines?.length >= 1 && (
          <div className="space-y-1.5 pt-2 border-t border-border/80">
            {quote.roomLines.map((line) => {
              const roomId = Number(line.room_id ?? line.id);
              const selection = selectionByRoomId.get(roomId);
              const roomType = resolveDisplayRoomType(selection, line);
              const summaryLabel = formatRoomTypeAndNumber({
                roomType,
                roomNumber: line.room_number,
                roomName: selection?.name || line.name,
                fallbackLabel: t('booking.room', 'Room'),
              });
              return (
                <div
                  key={line.room_id ?? line.id}
                  className="flex justify-between text-[11px] text-muted"
                >
                  <span className="truncate pr-2">{summaryLabel}</span>
                  <span className="text-text-secondary shrink-0">
                    {formatCurrency(Number(line.gross_subtotal ?? line.subtotal ?? 0), currency)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {quote && (
          <>
            <div
              className={`space-y-2 pt-2 border-t border-border/80 transition-opacity duration-300 ${
                quoteLoading ? 'opacity-70' : 'opacity-100'
              }`}
            >
              {summaryLines.map((line) => (
                <div key={line.label} className="flex justify-between text-muted">
                  <span className={line.highlight ? 'text-emerald-300 font-medium' : undefined}>
                    {line.label}
                  </span>
                  <span
                    className={
                      line.value < 0
                        ? line.highlight
                          ? 'text-emerald-300 font-semibold tabular-nums'
                          : 'text-emerald-400 tabular-nums'
                        : undefined
                    }
                  >
                    {line.value < 0 ? '−' : ''}
                    {formatCurrency(Math.abs(line.value), currency)}
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-border space-y-2">
              <div className="flex justify-between items-baseline gap-3">
                <div>
                  <span className="text-sm font-bold text-text block">
                    {t('booking.totalPayable', 'Total Payable')}
                  </span>
                  {quote.totalKHR != null && (
                    <span className="text-[10px] text-muted">
                      ≈ {Number(quote.totalKHR) > 0 ? `៛${Number(quote.totalKHR).toLocaleString()}` : '៛0'} KHR
                    </span>
                  )}
                </div>
                <span
                  className={`text-xl font-bold font-serif text-gold tabular-nums transition-opacity duration-300 ${
                    quoteLoading ? 'opacity-60' : 'opacity-100'
                  }`}
                >
                  {formatCurrency(quote.total, currency)}
                </span>
              </div>
              {quoteLoading ? (
                <span className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm">
                  <Spinner
                    iconOnly
                    iconClassName="w-4 h-4 text-amber-600 dark:text-amber-400"
                    label={t('booking.calculatingQuote', 'Updating rate...')}
                  />
                  {t('booking.calculatingQuote', 'Updating rate...')}
                </span>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default BookingSummaryDrawer;
