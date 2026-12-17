import React, { useCallback, useId, useMemo, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { FavoriteButton } from '../../components/catalog/FavoriteButton.jsx';
import { formatCurrency } from '../../util/currency.js';
import { clampDiningQuantity, MAX_DINING_LINE_QUANTITY } from './diningCartLimits.js';

function buildDetailChips(dish, t) {
  if (Array.isArray(dish?.detailChips) && dish.detailChips.length > 0) {
    return dish.detailChips.slice(0, 4).map((chip, index) => ({
      key: chip.key ?? `chip-${index}`,
      label: chip.label ?? '',
      value: chip.value ?? '',
    }));
  }

  const chips = [];
  const nutrition = dish?.nutrition;

  if (nutrition && typeof nutrition === 'object' && !Array.isArray(nutrition)) {
    Object.entries(nutrition).forEach(([key, value], index) => {
      if (value == null || String(value).trim() === '') return;
      if (chips.length >= 4) return;
      const label = t(`dining.detail.${key}`, key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
      chips.push({ key: `n-${index}`, label, value: String(value) });
    });
  }

  if (Array.isArray(nutrition)) {
    nutrition.forEach((entry, index) => {
      if (chips.length >= 4) return;
      if (typeof entry === 'string' && entry.trim()) {
        chips.push({ key: `s-${index}`, label: '', value: entry.trim() });
      } else if (entry && typeof entry === 'object') {
        const label = entry.label || entry.name || '';
        const value = entry.value;
        if (value != null && String(value).trim()) {
          chips.push({ key: `o-${index}`, label, value: String(value) });
        }
      }
    });
  }

  if (dish?.calories != null && Number.isFinite(Number(dish.calories)) && chips.length < 4) {
    chips.push({
      key: 'calories',
      label: t('dining.detailCalories', 'Calories'),
      value: `${Number(dish.calories)} kcal`,
    });
  }

  if (Array.isArray(dish?.ingredients)) {
    dish.ingredients.forEach((item, index) => {
      if (chips.length >= 4) return;
      if (typeof item === 'string' && item.trim()) {
        chips.push({
          key: `ing-${index}`,
          label: t('dining.detailIngredient', 'Ingredient'),
          value: item.trim(),
        });
      }
    });
  }

  return chips.slice(0, 4);
}

export function FoodDetail({
  dish,
  t,
  currency,
  onReserve,
  onBuyNow,
  onAddToCart,
  onView,
  onViewMenu,
  onClose,
  showClose = false,
  headingAs = 'h2',
  addToCartLoading = false,
}) {
  const [quantity, setQuantity] = useState(1);
  const quantityFieldId = useId();

  const clampQty = useCallback((value) => clampDiningQuantity(value), []);

  const lineTotal = useMemo(() => {
    const unit = Number(dish?.price);
    if (!Number.isFinite(unit)) return 0;
    return unit * clampQty(quantity);
  }, [dish?.price, quantity, clampQty]);

  const detailChips = useMemo(() => (dish ? buildDetailChips(dish, t) : []), [dish, t]);

  if (!dish) return null;

  const Title = headingAs;
  const available = dish.isAvailable !== false;
  const unitPrice = Number(dish.price);
  const hasUnitPrice = Number.isFinite(unitPrice);
  const showChefsPick = dish.isChefsPick === true || dish.chefsPick === true;
  const summaryAvg = dish?.reviewSummary?.average_rating ?? dish?.reviewSummary?.averageRating;
  const summaryTotal = dish?.reviewSummary?.total_reviews ?? dish?.reviewSummary?.totalReviews;
  const hasApprovedSummary =
    Number(summaryTotal) > 0 && summaryAvg != null && Number.isFinite(Number(summaryAvg));
  const displayRating = hasApprovedSummary ? Number(summaryAvg) : null;
  const reviewCount = hasApprovedSummary ? Number(summaryTotal) : null;

  const handleDecrease = () => setQuantity((q) => clampQty(q - 1));
  const handleIncrease = () => setQuantity((q) => clampQty(q + 1));

  const handleAdd = () => {
    if (!available || addToCartLoading) return;
    const qty = clampQty(quantity);
    if (onAddToCart) {
      onAddToCart(dish, qty);
      return;
    }
    (onBuyNow || onReserve)?.();
  };

  const addHandler = onAddToCart || onBuyNow || onReserve;
  const addDisabled = !available || !addHandler || addToCartLoading;

  const addButtonLabel =
    onAddToCart && hasUnitPrice
      ? `${t('dining.addToCart', 'Add to cart')} · ${formatCurrency(lineTotal, currency)}`
      : onAddToCart
        ? t('dining.addToCart', 'Add to cart')
        : t('dining.buyNow', 'Buy now');

  return (
    <div className="relative rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-sm">
      {showClose && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full border border-border bg-surface hover:bg-surface-hover text-muted hover:text-text transition-colors cursor-pointer z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
          aria-label={t('dining.closeDishDetail', 'Close dish details')}
        >
          <X className="w-4 h-4" aria-hidden />
        </button>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10 items-start">
        <div className="relative min-w-0">
          {dish.image ? (
            <img
              src={dish.image}
              alt={dish.name}
              className="w-full rounded-xl aspect-[4/3] object-cover border border-border/60"
            />
          ) : (
            <div
              className="w-full rounded-xl aspect-[4/3] border border-border bg-bg flex items-center justify-center text-muted text-sm"
              role="img"
              aria-label={dish.name}
            />
          )}
          {dish.id && (
            <div className="absolute top-3 right-3 z-10">
              <FavoriteButton kind="dish" id={dish.id} size="lg" />
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <Title className="text-2xl sm:text-3xl font-serif font-bold text-text leading-tight pr-2">
              {dish.name}
            </Title>
            {hasUnitPrice && (
              <span className="text-2xl font-bold text-text tabular-nums shrink-0">
                {formatCurrency(unitPrice, currency)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                available ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${available ? 'bg-emerald-500' : 'bg-muted'}`}
                aria-hidden
              />
              {available
                ? t('dining.availableNow', 'Available')
                : t('dining.unavailableNow', 'Unavailable')}
            </span>

            {showChefsPick && (
              <span className="text-[10px] uppercase tracking-wider font-semibold px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-800 dark:text-sky-300 border border-sky-500/25">
                {t('dining.chefsPickBadge', "Chef's pick")}
              </span>
            )}

            {displayRating != null && (reviewCount == null || reviewCount > 0) && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-900 dark:text-amber-200 border border-amber-500/25">
                <span className="text-amber-600 dark:text-amber-400" aria-hidden>
                  ★
                </span>
                {displayRating.toFixed(1)}
                {reviewCount != null ? (
                  <span className="font-normal text-amber-800/80 dark:text-amber-200/80">
                    ({reviewCount})
                  </span>
                ) : null}
              </span>
            )}
          </div>

          {dish.longDescription ? (
            <p className="text-sm text-text-secondary leading-relaxed">{dish.longDescription}</p>
          ) : dish.description ? (
            <p className="text-sm text-text-secondary leading-relaxed">{dish.description}</p>
          ) : null}

          {detailChips.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-serif font-bold text-text">
                {t('dining.detailsAndIngredients', 'Details & Ingredients')}
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {detailChips.map((chip) => (
                  <div
                    key={chip.key}
                    className="rounded-xl border border-border bg-bg/60 dark:bg-bg/40 px-3 py-2.5 text-xs leading-snug"
                  >
                    {chip.label ? (
                      <>
                        <span className="text-muted">{chip.label}: </span>
                        <span className="text-text font-medium">{chip.value}</span>
                      </>
                    ) : (
                      <span className="text-text font-medium">{chip.value}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {addHandler && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-2">
              <div
                className="inline-flex items-center border border-border rounded-full overflow-hidden bg-bg/50 shrink-0"
                role="group"
                aria-labelledby={quantityFieldId}
              >
                <span id={quantityFieldId} className="sr-only">
                  {t('dining.quantity', 'Quantity')}
                </span>
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={!available || quantity <= 1}
                  className="p-2.5 hover:bg-surface-hover text-text cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/50"
                  aria-label={t('dining.decreaseQty', 'Decrease quantity')}
                >
                  <Minus className="w-4 h-4" aria-hidden />
                </button>
                <span
                  className="min-w-[2.5rem] text-center text-sm font-semibold tabular-nums text-text px-1"
                  aria-live="polite"
                >
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={!available || quantity >= MAX_DINING_LINE_QUANTITY}
                  className="p-2.5 hover:bg-surface-hover text-text cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/50"
                  aria-label={t('dining.increaseQty', 'Increase quantity')}
                >
                  <Plus className="w-4 h-4" aria-hidden />
                </button>
              </div>

              <Button
                variant="primary"
                size="md"
                type="button"
                className="w-full sm:flex-1 sm:min-w-0 rounded-full"
                onClick={handleAdd}
                disabled={addDisabled}
                isLoading={addToCartLoading}
              >
                {addButtonLabel}
              </Button>
            </div>
          )}

          {(onView || onViewMenu) && (
            <div className="flex flex-wrap gap-3 pt-1">
              {onView && (
                <Button variant="outline" size="md" type="button" onClick={onView}>
                  {t('dining.viewDish', 'View dish')}
                </Button>
              )}
              {onViewMenu && (
                <Button variant="outline" size="md" type="button" onClick={onViewMenu}>
                  {t('dining.viewFullMenu', 'View Full Menu')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
