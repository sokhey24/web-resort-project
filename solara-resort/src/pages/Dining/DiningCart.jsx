import React, { useCallback, useMemo, useState } from 'react';
import { Loader2, Tag } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { formatCurrency } from '../../util/currency.js';
import { getApiErrorMessage, localizeApiMessage } from '../../services/api/errors.js';
import { getPricingSettings } from '../../store/pricingSettings.js';

function toCents(value) {
  return Math.round((Number(value) || 0) * 100);
}

function toMoney(cents) {
  return Math.round(cents) / 100;
}

/** Half-up percent of integer cents (mirrors PricingService::percentOf). */
function percentOfCents(cents, rateDecimal) {
  if (cents <= 0 || rateDecimal <= 0) return 0;
  const basisPoints = Math.round(rateDecimal * 100 * 100);
  return Math.floor((cents * basisPoints + 5000) / 10000);
}

export function getDiningPriceBreakdown(
  subtotal,
  discountAmount = 0,
  rates = getPricingSettings()
) {
  const subtotalCents = toCents(Math.max(0, Number(subtotal) || 0));
  const discountCents = Math.min(subtotalCents, toCents(Math.max(0, Number(discountAmount) || 0)));
  const netCents = Math.max(0, subtotalCents - discountCents);
  const taxRate = Math.max(0, Number(rates?.tax_rate) || 0);
  const serviceRate = Math.max(0, Number(rates?.service_charge_rate) || 0);
  const taxInclusive = Boolean(rates?.tax_inclusive);

  let taxCents = 0;
  let serviceCents = 0;
  let totalCents = netCents;

  if (!taxInclusive) {
    taxCents = taxRate > 0 ? percentOfCents(netCents, taxRate) : 0;
    serviceCents = serviceRate > 0 ? percentOfCents(netCents, serviceRate) : 0;
    totalCents = netCents + taxCents + serviceCents;
  }

  return {
    subtotal: toMoney(subtotalCents),
    discountAmount: toMoney(discountCents),
    netSubtotal: toMoney(netCents),
    tax: toMoney(taxCents),
    serviceCharge: toMoney(serviceCents),
    taxRate,
    serviceChargeRate: serviceRate,
    taxInclusive,
    grandTotal: toMoney(totalCents),
    totalCents,
  };
}

export function estimateDiningTotalWithPromo(subtotal, discountAmount = 0, rates) {
  return getDiningPriceBreakdown(subtotal, discountAmount, rates).grandTotal;
}

/**
 * Dining checkout promo accordion — used from the order summary drawer / cart modal.
 */
export function DiningPromoAccordion({
  subtotal,
  branchId,
  currency,
  t,
  promo,
  onPromoChange,
  validateCustomerCoupon,
  addToast,
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(promo?.code || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const estimatedTotal = useMemo(
    () => estimateDiningTotalWithPromo(subtotal, promo?.discountAmount ?? 0),
    [subtotal, promo?.discountAmount]
  );

  const applyPromo = useCallback(async () => {
    const code = input.trim();
    if (!code) {
      onPromoChange?.(null);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await validateCustomerCoupon({
        code,
        scope: 'restaurant',
        branch_id: branchId || undefined,
        amount: subtotal,
      });
      onPromoChange?.({
        code: result.code || code,
        couponId: result.coupon_id,
        discountAmount: Number(result.discount_amount ?? 0),
        description: result.description,
      });
      addToast?.(
        t('dining.promoApplied', 'Promo code applied to your order.'),
        'success'
      );
    } catch (err) {
      const message =
        localizeApiMessage(err?.response?.data?.errors?.coupon_code?.[0], t) ||
        getApiErrorMessage(err, t('dining.promoInvalid', 'This promo code cannot be applied.'), t);
      setError(message);
      onPromoChange?.(null);
    } finally {
      setLoading(false);
    }
  }, [input, branchId, subtotal, validateCustomerCoupon, onPromoChange, addToast, t]);

  const clearPromo = () => {
    setInput('');
    setError('');
    onPromoChange?.(null);
  };

  return (
    <div className="border border-border rounded-[var(--radius-card)] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-text bg-bg/50 hover:bg-bg/80 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-gold" />
          {t('dining.promoAccordion', 'Have a Dining Voucher or Promo Code?')}
        </span>
        <span className="text-muted text-lg leading-none">{open ? '−' : '+'}</span>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-1 space-y-3 border-t border-border bg-bg/30">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('dining.promoPlaceholder', 'Enter code')}
              className="flex-1 min-w-0 bg-surface border border-border rounded px-3 py-2 text-sm text-text focus:outline-none focus:border-gold"
              autoComplete="off"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={applyPromo}
              disabled={loading}
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t('common.apply', 'Apply')}
            </Button>
          </div>

          {error ? <p className="text-xs text-red-400">{error}</p> : null}

          {promo?.code && promo.discountAmount > 0 ? (
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 text-emerald-300 px-2.5 py-1 text-xs font-semibold">
                {t('dining.promoBadge', 'Promo {{code}}', { code: promo.code }).replace(
                  '{{code}}',
                  promo.code
                )}
                : −{formatCurrency(promo.discountAmount, currency)}
              </span>
              <button
                type="button"
                onClick={clearPromo}
                className="text-[11px] text-muted hover:text-text underline cursor-pointer"
              >
                {t('common.remove', 'Remove')}
              </button>
            </div>
          ) : null}

          {promo?.discountAmount > 0 ? (
            <p className="text-[11px] text-muted">
              {t('dining.estimatedTotal', 'Estimated total due')}:{' '}
              <span className="text-gold font-semibold tabular-nums">
                {formatCurrency(estimatedTotal, currency)}
              </span>
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default DiningPromoAccordion;
