import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Banknote,
  BedDouble,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Button } from '../../components/ui/Button.jsx';
import StripeCardCheckout, {
  isBelowCardMinimum,
  STRIPE_REDIRECT_PARAMS,
} from '../../components/payment/StripeCardCheckout.jsx';
import { formatCurrency, formatMoneyUsd } from '../../util/currency.js';
import { formatKhqrAmount } from '../../util/khqr.js';
import { useKhqrSession } from '../../hooks/useKhqrSession.js';
import { useApp } from '../../context/AppContext.jsx';
import { useDiningCart } from './DiningCartContext.jsx';
import { DINING_AUTH_GATE } from '../../util/customerAuthOptions.js';
import { DiningPromoAccordion, getDiningPriceBreakdown } from './DiningCart.jsx';
import { ensurePricingSettings, getPricingSettings } from '../../store/pricingSettings.js';
import { formatPercentSuffix } from '../../util/formatPercentSuffix.js';
import { pickChargeToRoomBooking } from '../../util/diningChargeToRoom.js';

const PAYMENT_CASH = 'cash';
const PAYMENT_KHQR = 'khqr';
const PAYMENT_CARD = 'card';
const PAYMENT_ROOM = 'charge_to_room';
const FOOD_ORDER_RETURN_PARAM = 'food_order';
/** Space between site header and top of floating cart (px). */
const CART_GAP_BELOW_HEADER_PX = 16;
const CART_VIEWPORT_BOTTOM_PX = 16;

function useCartTopOffsetPx() {
  const [topPx, setTopPx] = useState(148);

  useEffect(() => {
    const measure = () => {
      const header = document.querySelector('header');
      if (!header) return;
      setTopPx(Math.ceil(header.getBoundingClientRect().height) + CART_GAP_BELOW_HEADER_PX);
    };

    measure();
    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('scroll', measure, { passive: true });

    const header = document.querySelector('header');
    if (!header || typeof ResizeObserver === 'undefined') {
      return () => {
        window.removeEventListener('resize', measure);
        window.removeEventListener('scroll', measure);
      };
    }

    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, []);

  return topPx;
}
export const DINING_CART_OPEN_FLAG = 'solara-open-dining-cart';
export const DINING_CART_OPEN_EVENT = 'solara:dining-cart-open';

/** Routes where `CardlistSummaryOrder` is mounted (navbar cart can open in place). */
export function isDiningCartSurfacePath(pathname) {
  return (
    pathname === '/' ||
    pathname === '/dining' ||
    pathname === '/dining/menu' ||
    pathname.startsWith('/dining/menu/') ||
    pathname === '/account' ||
    pathname.startsWith('/account/') ||
    pathname.startsWith('/facilities/')
  );
}
export function CardlistSummaryOrder({
  branchId: pageBranchId = null,
  items,
  currency,
  t,
  onIncrement,
  onDecrement,
  onRemove,
  onCheckoutConfirm,
  onCartClear,
  checkoutLoading = false,
  total,
  totalCount,
}) {
  const { user, ensureCustomerAuthenticated, addToast, validateCustomerCoupon, diningPromo, setDiningPromo, bookings } =
    useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    ensureAuthenticated,
    fulfillmentType,
    roomNumber,
    checkoutBookingId,
    activeStayBooking,
    clearCheckoutPaymentSession,
  } = useDiningCart();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [cartFocused, setCartFocused] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_CASH);
  const [khqrRaw, setKhqrRaw] = useState(null);
  /** Food order awaiting card payment: `{ id, amount }`. */
  const [cardOrder, setCardOrder] = useState(null);
  const [cardPaid, setCardPaid] = useState(false);
  const [foodOrderId, setFoodOrderId] = useState(null);
  const [orderCode, setOrderCode] = useState('');
  const [checkoutFieldErrors, setCheckoutFieldErrors] = useState([]);
  const cartTopPx = useCartTopOffsetPx();
  const [pricingRates, setPricingRates] = useState(() => getPricingSettings());

  useEffect(() => {
    ensurePricingSettings().then((rates) => setPricingRates(rates));
  }, []);

  const khqrEnabled = confirmOpen && Boolean(khqrRaw);

  const handleKhqrPaid = useCallback(() => {
    onCartClear?.();
    setDiningPromo?.(null);
    addToast?.(
      `${t('payment.successTitle', 'Payment Successful!')} ${t('payment.confirmedDesc', 'Your payment has been confirmed.')}`,
      'success'
    );
    // Keep confirmOpen = true so the guest sees the green Payment Successful panel in the modal!
  }, [onCartClear, addToast, t, setDiningPromo]);

  const handleCardPaid = useCallback(() => {
    setCardPaid(true);
    handleKhqrPaid();
  }, [handleKhqrPaid]);

  // Back from a 3D Secure bank redirect: reopen the modal on the card panel for that order.
  const cardRedirect = useMemo(() => {
    const intentId = searchParams.get('payment_intent');
    const orderId = searchParams.get(FOOD_ORDER_RETURN_PARAM);
    if (!intentId || !orderId) return null;
    return { intentId, orderId, redirectStatus: searchParams.get('redirect_status') || '' };
  }, [searchParams]);

  useEffect(() => {
    if (!cardRedirect) return;
    setPaymentMethod(PAYMENT_CARD);
    setCardOrder((current) =>
      String(current?.id) === cardRedirect.orderId ? current : { id: cardRedirect.orderId, amount: null }
    );
    setConfirmOpen(true);
  }, [cardRedirect]);

  const clearCardRedirect = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        [...STRIPE_REDIRECT_PARAMS, FOOD_ORDER_RETURN_PARAM].forEach((key) => next.delete(key));
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const khqr = useKhqrSession(null, {
    enabled: khqrEnabled,
    initialPayment: khqrRaw,
    foodOrderId,
    onPaid: handleKhqrPaid,
    qrEmptyLabel: t('payment.qrUnavailable'),
  });

  const chargeToRoomTarget = useMemo(
    () =>
      pickChargeToRoomBooking({
        bookings,
        activeStayBooking,
        checkoutBookingId,
      }),
    [bookings, activeStayBooking, checkoutBookingId]
  );

  const canChargeToRoom = chargeToRoomTarget.apiId != null;

  useEffect(() => {
    if (!confirmOpen) {
      setKhqrRaw(null);
      setCardOrder(null);
      setCardPaid(false);
      setFoodOrderId(null);
      setOrderCode('');
      khqr.cleanup?.();
    }
  }, [confirmOpen, khqr.cleanup]);

  useEffect(() => {
    if (confirmOpen) return;
    clearCheckoutPaymentSession?.();
  }, [items, confirmOpen, clearCheckoutPaymentSession]);

  useEffect(() => {
    if (!cartFocused || confirmOpen) return undefined;
    const onDocPointerDown = (e) => {
      const el = e.target.closest?.('[data-dining-order-summary]');
      if (!el) setCartFocused(false);
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [cartFocused, confirmOpen]);

  useEffect(() => {
    const onBlurCart = () => setCartFocused(false);
    window.addEventListener('solara:dining-cart-blur', onBlurCart);
    return () => window.removeEventListener('solara:dining-cart-blur', onBlurCart);
  }, []);

  const revealCart = useCallback(() => {
    setCollapsed(false);
    setCartFocused(true);
  }, []);

  useEffect(() => {
    if (sessionStorage.getItem(DINING_CART_OPEN_FLAG) === '1') {
      sessionStorage.removeItem(DINING_CART_OPEN_FLAG);
      revealCart();
    }
  }, [revealCart]);

  useEffect(() => {
    const onOpenCart = () => revealCart();
    window.addEventListener(DINING_CART_OPEN_EVENT, onOpenCart);
    return () => window.removeEventListener(DINING_CART_OPEN_EVENT, onOpenCart);
  }, [revealCart]);

  const priceBreakdown = useMemo(
    () => getDiningPriceBreakdown(total, diningPromo?.discountAmount, pricingRates),
    [total, diningPromo?.discountAmount, pricingRates]
  );
  const displayTotal = priceBreakdown.grandTotal;
  const khrGrandLabel = useMemo(() => {
    const khr = formatCurrency(priceBreakdown.grandTotal, 'KHR');
    return `≈ ${khr}`;
  }, [priceBreakdown.grandTotal]);

  const formatTaxLine = (amount, rate, inclusive, includedLabel, zeroLabel) => {
    if (inclusive) return includedLabel;
    if (rate <= 0) return zeroLabel;
    return `+${formatCurrency(amount, currency)}`;
  };

  const paymentOptions = useMemo(() => {
    const methods = [
      {
        id: PAYMENT_KHQR,
        icon: QrCode,
        title: t('dining.payKhqr', 'Bakong KHQR'),
        desc: t('dining.payKhqrDesc', 'Scan to pay with any bank app'),
      },
      {
        id: PAYMENT_CARD,
        icon: CreditCard,
        title: t('dining.payCard', 'Credit / Debit Card'),
        desc: t('dining.payCardDesc', 'Visa, Mastercard and more via Stripe'),
      },
      {
        id: PAYMENT_CASH,
        icon: Banknote,
        title: t('dining.payCash', 'Cash on Delivery'),
        desc: t('dining.payCashDesc', 'Pay cash to server / upon delivery'),
      },
    ];
    if (canChargeToRoom) {
      methods.push({
        id: PAYMENT_ROOM,
        icon: BedDouble,
        title: t('dining.chargeToRoom', 'Charge to Room'),
        desc: t('dining.chargeToRoomDesc', 'Bill directly to your room folio'),
      });
    }
    return methods;
  }, [canChargeToRoom, t]);

  useEffect(() => {
    if (!confirmOpen) return;
    if (paymentMethod === PAYMENT_ROOM && !canChargeToRoom) {
      setPaymentMethod(PAYMENT_CASH);
    }
  }, [confirmOpen, paymentMethod, canChargeToRoom]);

  if (items.length === 0 && !confirmOpen) {
    return null;
  }

  const handleBuyNowClick = () => {
    if (!user) {
      ensureCustomerAuthenticated(DINING_AUTH_GATE);
      return;
    }
    setCartFocused(true);
    setConfirmOpen(true);
  };

  const handleConfirm = async () => {
    if (!ensureAuthenticated?.()) return;

    setCheckoutFieldErrors([]);

    const checkoutFulfillment =
      paymentMethod === PAYMENT_ROOM ? 'room_delivery' : fulfillmentType || 'dine_in';
    const resolvedBookingId =
      paymentMethod === PAYMENT_ROOM
        ? chargeToRoomTarget.apiId
        : checkoutFulfillment === 'room_delivery'
          ? chargeToRoomTarget.apiId
          : null;
    const result = await onCheckoutConfirm?.({
      paymentMethod,
      fulfillmentType: checkoutFulfillment,
      bookingId: resolvedBookingId,
    });
    if (!result?.ok) {
      if (Array.isArray(result?.fieldErrors) && result.fieldErrors.length > 0) {
        setCheckoutFieldErrors(result.fieldErrors);
      }
      return;
    }

    const code = result.order?.order_code ?? '';
    setOrderCode(code);
    setFoodOrderId(result.order?.id ?? null);

    if (paymentMethod === PAYMENT_KHQR && result.khqr) {
      setKhqrRaw(result.khqr);
      return;
    }

    if (paymentMethod === PAYMENT_CARD && result.order?.id) {
      setCardOrder({ id: result.order.id, amount: result.order.total ?? null });
      return;
    }

    setConfirmOpen(false);
  };

  const showKhqrPanel = Boolean(khqrRaw);
  const khqrPhase = khqr.phase;
  const showCardPanel = Boolean(cardOrder) && !cardPaid;
  const paymentSucceeded = khqrPhase === 'success' || cardPaid;
  const orderPlaced = showKhqrPanel || Boolean(cardOrder);
  const cardBelowMinimum =
    paymentMethod === PAYMENT_CARD && !cardOrder && isBelowCardMinimum(displayTotal, 'USD');

  return (
    <>
      <aside
        className={`fixed right-3 sm:right-6 z-[40] w-[min(calc(100vw-1.5rem),22rem)] flex flex-col min-h-0 pointer-events-auto transition-[z-index] duration-200 ${
          cartFocused && !confirmOpen ? 'z-[45]' : ''
        }`}
        style={{
          top: cartTopPx,
          bottom: `max(${CART_VIEWPORT_BOTTOM_PX}px, env(safe-area-inset-bottom, 0px))`,
        }}
        aria-label={t('dining.orderSummary', 'Order summary')}
        onPointerDown={() => setCartFocused(true)}
        data-dining-order-summary
      >
        <div className="flex flex-col flex-1 min-h-0 h-full max-h-full bg-surface border border-border rounded-[var(--radius-card)] shadow-2xl overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-border bg-surface-elevated/80">
            <div className="flex items-center gap-2 min-w-0">
              <ShoppingBag className="w-4 h-4 text-gold shrink-0" aria-hidden />
              <h2 className="text-sm font-serif font-bold text-text truncate">
                {t('dining.orderSummary', 'Order summary')}
              </h2>
              <span className="text-[10px] font-semibold uppercase tracking-wide bg-gold/15 text-gold px-2 py-0.5 rounded-full shrink-0">
                {totalCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="text-xs text-muted hover:text-text px-2 py-1 cursor-pointer"
              aria-expanded={!collapsed}
            >
              {collapsed ? t('dining.showCart', 'Show') : t('dining.hideCart', 'Hide')}
            </button>
          </div>

          {!collapsed && (
            <div className="flex flex-col flex-1 min-h-0">
              {items.length > 1 && (
                <p className="shrink-0 px-3 pt-2 text-[10px] text-muted tabular-nums">
                  {items.length} {t('dining.cartScrollHint', 'items — scroll to see all')}
                </p>
              )}
              <ul
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 space-y-3 [scrollbar-gutter:stable]"
                aria-label={t('dining.cartItemsList', 'Cart items')}
              >
                {items.map((line) => {
                  const lineTotal = line.price * line.quantity;
                  return (
                    <li
                      key={line.id}
                      className="flex gap-3 p-2 rounded-lg border border-border/80 bg-bg/50"
                    >
                      <img
                        src={line.image}
                        alt=""
                        className="w-14 h-14 rounded-md object-cover shrink-0 border border-border"
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <p className="text-xs font-serif font-bold text-text line-clamp-2 leading-snug">
                          {line.name}
                        </p>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="inline-flex items-center border border-border rounded-[var(--radius-button)] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => onDecrement?.(line.id)}
                              className="p-1.5 hover:bg-surface-hover text-text cursor-pointer"
                              aria-label={t('dining.decreaseQty', 'Decrease quantity')}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2 text-xs font-semibold min-w-[2rem] text-center tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onIncrement?.(line.id)}
                              className="p-1.5 hover:bg-surface-hover text-text cursor-pointer"
                              aria-label={t('dining.increaseQty', 'Increase quantity')}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemove?.(line.id)}
                            className="text-[10px] uppercase tracking-wide text-error hover:underline cursor-pointer inline-flex items-center gap-0.5"
                          >
                            <X className="w-3 h-3" aria-hidden />
                            {t('common.cancel', 'Cancel')}
                          </button>
                        </div>
                        <p className="text-xs font-semibold text-gold tabular-nums">
                          {formatCurrency(lineTotal, currency)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="shrink-0 border-t border-border p-4 space-y-3 bg-surface-elevated/40 shadow-[0_-10px_28px_rgba(0,0,0,0.15)]">
                <div className="space-y-1.5 py-3 border-t border-border/50 text-xs text-muted">
                  <div className="flex justify-between">
                    <span>{t('dining.subtotal', 'Subtotal')}</span>
                    <span className="tabular-nums font-medium text-text">
                      {formatMoneyUsd(priceBreakdown.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>
                      {t('dining.serviceCharge', 'Service Charge')}
                      {priceBreakdown.taxInclusive || priceBreakdown.serviceChargeRate <= 0
                        ? ''
                        : formatPercentSuffix(priceBreakdown.serviceChargeRate)}
                    </span>
                    <span className="tabular-nums">
                      {formatTaxLine(
                        priceBreakdown.serviceCharge,
                        priceBreakdown.serviceChargeRate,
                        priceBreakdown.taxInclusive,
                        t('dining.included', 'Included'),
                        formatMoneyUsd(0)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>
                      {t('dining.tax', 'VAT / Tax')}
                      {priceBreakdown.taxInclusive || priceBreakdown.taxRate <= 0
                        ? ''
                        : formatPercentSuffix(priceBreakdown.taxRate)}
                    </span>
                    <span className="tabular-nums">
                      {formatTaxLine(
                        priceBreakdown.tax,
                        priceBreakdown.taxRate,
                        priceBreakdown.taxInclusive,
                        t('dining.included', 'Included'),
                        formatMoneyUsd(0)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-serif font-bold text-text pt-1 border-t border-border/30">
                    <span>{t('dining.totalDue', 'Grand Total')}</span>
                    <span className="text-gold tabular-nums text-right leading-tight">
                      <span className="block">{formatMoneyUsd(priceBreakdown.grandTotal)}</span>
                      <span className="block text-[10px] font-medium text-muted">{khrGrandLabel}</span>
                    </span>
                  </div>
                </div>
                <Button variant="gold" size="md" type="button" className="w-full" onClick={handleBuyNowClick}>
                  {t('dining.buyNow', 'Buy Now')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {confirmOpen && (
        <div
          className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/75 backdrop-blur-sm"
          data-dining-order-summary
          role="dialog"
          aria-modal="true"
          aria-labelledby="dining-order-confirm-title"
        >
          <div className="flex min-h-[100dvh] items-center justify-center p-4 sm:p-6 py-8">
            <div
              className="w-full max-w-4xl max-h-[calc(100dvh-2rem)] flex flex-col bg-surface border border-border rounded-[var(--radius-modal)] shadow-2xl overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto p-5 sm:p-8">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10">
                  {/* Left: order summary */}
                  <div className="flex flex-col gap-4 min-w-0">
                    <div>
                      <h3
                        id="dining-order-confirm-title"
                        className="text-xl sm:text-2xl font-serif font-bold text-text"
                      >
                        {t('dining.confirmOrderTitle', 'Confirm your order?')}
                      </h3>
                      <p className="text-xs sm:text-sm text-muted leading-relaxed mt-2">
                        {t(
                          'dining.confirmOrderDesc',
                          'We will hold these dishes for your table reservation. You can adjust seating details on the next step.'
                        )}
                      </p>
                    </div>

                    <ul className="text-xs sm:text-sm space-y-2 border border-border rounded-[var(--radius-card)] p-4 bg-bg/40 max-h-[min(55dvh,24rem)] overflow-y-auto overscroll-contain touch-pan-y [scrollbar-gutter:stable]">
                      {items.map((line) => (
                        <li
                          key={line.id}
                          className="flex flex-row items-center justify-between gap-3 py-2 border-b border-border/60 last:border-0"
                        >
                          <div className="flex flex-row items-center gap-3 min-w-0 flex-1">
                            <img
                              src={line.image}
                              alt=""
                              className="w-12 h-12 rounded-md object-cover shrink-0 border border-border"
                            />
                            <span className="text-text-secondary line-clamp-2">
                              {line.name} × {line.quantity}
                            </span>
                          </div>
                          <span className="font-medium text-text tabular-nums shrink-0">
                            {formatCurrency(line.price * line.quantity, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <DiningPromoAccordion
                      subtotal={total}
                      branchId={items[0]?.branchId ?? pageBranchId ?? null}
                      currency={currency}
                      t={t}
                      promo={diningPromo}
                      onPromoChange={setDiningPromo}
                      validateCustomerCoupon={validateCustomerCoupon}
                      addToast={addToast}
                    />

                    <div className="mt-4 pt-3 border-t border-border/60 space-y-2 text-sm">
                      <div className="flex justify-between text-muted">
                        <span>{t('dining.subtotal', 'Food Subtotal')}</span>
                        <span className="tabular-nums">{formatCurrency(priceBreakdown.subtotal, currency)}</span>
                      </div>

                      {priceBreakdown.discountAmount > 0 ? (
                        <div className="flex justify-between text-emerald-500 font-medium">
                          <span>{t('dining.discount', 'Voucher Discount')}</span>
                          <span className="tabular-nums">
                            -{formatCurrency(priceBreakdown.discountAmount, currency)}
                          </span>
                        </div>
                      ) : null}

                      <div className="flex justify-between text-muted">
                        <span>
                          {t('dining.serviceCharge', 'Service Charge')}
                          {priceBreakdown.taxInclusive || priceBreakdown.serviceChargeRate <= 0
                            ? ''
                            : formatPercentSuffix(priceBreakdown.serviceChargeRate)}
                        </span>
                        <span className="tabular-nums">
                          {formatTaxLine(
                            priceBreakdown.serviceCharge,
                            priceBreakdown.serviceChargeRate,
                            priceBreakdown.taxInclusive,
                            t('dining.included', 'Included'),
                            formatMoneyUsd(0)
                          )}
                        </span>
                      </div>

                      <div className="flex justify-between text-muted">
                        <span>
                          {t('dining.tax', 'VAT / Tax')}
                          {priceBreakdown.taxInclusive || priceBreakdown.taxRate <= 0
                            ? ''
                            : formatPercentSuffix(priceBreakdown.taxRate)}
                        </span>
                        <span className="tabular-nums">
                          {formatTaxLine(
                            priceBreakdown.tax,
                            priceBreakdown.taxRate,
                            priceBreakdown.taxInclusive,
                            t('dining.included', 'Included'),
                            formatMoneyUsd(0)
                          )}
                        </span>
                      </div>

                      <div className="flex justify-between text-base font-serif font-bold text-text pt-2 border-t border-border/80">
                        <span className="text-gold">{t('dining.totalDue', 'Grand Total')}</span>
                        <span className="text-gold text-lg tabular-nums text-right leading-tight">
                          <span className="block">{formatMoneyUsd(displayTotal)}</span>
                          <span className="block text-xs font-medium text-muted">{khrGrandLabel}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: payment */}
                  <div className="flex flex-col gap-4 min-w-0">
                    {checkoutFieldErrors.length > 0 && (
                      <div
                        role="alert"
                        className="rounded-[var(--radius-card)] border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-left space-y-1.5"
                      >
                        <p className="text-xs font-semibold text-rose-300">
                          {t('dining.checkoutFixFields', 'Please fix the following and try again:')}
                        </p>
                        <ul className="text-xs text-rose-200/95 list-disc list-inside space-y-0.5">
                          {checkoutFieldErrors.map((row) => (
                            <li key={`${row.field}:${row.message}`}>{row.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <p className="text-xs font-semibold text-text uppercase tracking-wide">
                      {t('dining.paymentMethod', 'Payment method')}
                    </p>
                    <div className="flex flex-row flex-wrap gap-3">
                      {paymentOptions.map((option) => {
                        const Icon = option.icon;
                        const selected = paymentMethod === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            disabled={orderPlaced && !selected}
                            onClick={() => setPaymentMethod(option.id)}
                            className={`flex-1 text-left p-3 sm:p-4 rounded-[var(--radius-card)] border-2 transition-colors cursor-pointer min-w-0 min-w-[9rem] disabled:opacity-50 disabled:cursor-not-allowed ${
                              selected
                                ? 'border-gold bg-gold/10 shadow-sm'
                                : 'border-border bg-bg/40 hover:border-gold/40'
                            }`}
                          >
                            <div className="flex flex-row items-center gap-2 mb-1.5">
                              <Icon
                                className={`w-4 h-4 shrink-0 ${selected ? 'text-gold' : 'text-muted'}`}
                              />
                              <span className="text-xs font-semibold text-text">{option.title}</span>
                            </div>
                            <p className="text-[10px] sm:text-[11px] text-muted leading-relaxed">
                              {option.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {paymentMethod === PAYMENT_CASH && (
                      <p className="text-xs text-muted bg-bg/50 border border-border rounded-[var(--radius-card)] p-4 leading-relaxed flex-1">
                        {t(
                          'dining.payCashNote',
                          'Your order will be sent to the kitchen. Please pay in cash to your server.'
                        )}
                      </p>
                    )}

                    {paymentMethod === PAYMENT_KHQR && !showKhqrPanel && (
                      <p className="text-xs text-muted bg-bg/50 border border-border rounded-[var(--radius-card)] p-4 leading-relaxed">
                        {t(
                          'dining.payKhqrHold',
                          'Confirm to create your order and generate a Bakong KHQR for the exact total from our kitchen system.'
                        )}
                      </p>
                    )}

                    {paymentMethod === PAYMENT_CARD && !cardOrder && (
                      <p
                        className={`text-xs border rounded-[var(--radius-card)] p-4 leading-relaxed ${
                          cardBelowMinimum
                            ? 'text-amber-200 bg-amber-500/10 border-amber-500/30'
                            : 'text-muted bg-bg/50 border-border'
                        }`}
                      >
                        {cardBelowMinimum
                          ? t(
                              'payment.cardMinimumNotice',
                              'Card payments require a minimum of $0.50 USD. For smaller amounts, please pay with KHQR (Bakong).'
                            )
                          : t(
                              'dining.payCardHold',
                              'Confirm to create your order, then enter your card details securely to pay the exact total.'
                            )}
                      </p>
                    )}

                    {showCardPanel && (
                      <div className="rounded-[var(--radius-card)] border border-border bg-bg/50 p-4 sm:p-6 space-y-3">
                        {orderCode && (
                          <p className="text-xs font-semibold text-text text-center">
                            {t('payment.orderReference', 'Order Reference')}: {orderCode}
                          </p>
                        )}
                        <StripeCardCheckout
                          foodOrderId={cardOrder.id}
                          returnParams={{ [FOOD_ORDER_RETURN_PARAM]: cardOrder.id }}
                          amount={cardOrder.amount}
                          currency="USD"
                          onPaid={handleCardPaid}
                          redirectReturn={
                            cardRedirect && cardRedirect.orderId === String(cardOrder.id) ? cardRedirect : null
                          }
                          onRedirectHandled={clearCardRedirect}
                          t={t}
                        />
                      </div>
                    )}

                    {paymentSucceeded && (
                      <div className="rounded-[var(--radius-card)] border border-emerald-500/40 bg-emerald-500/10 p-6 space-y-4 text-center flex-1 flex flex-col justify-center">
                        <motion.div
                          initial={{ scale: 0.85, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                        >
                          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" aria-hidden />
                        </motion.div>
                        <p className="text-lg font-serif font-bold text-text">
                          {t('payment.successTitle', 'Payment Successful!')}
                        </p>
                        <p className="text-xs text-muted">
                          {t('payment.confirmedDesc', 'Your payment has been confirmed.')}
                        </p>
                        {orderCode && (
                          <p className="text-xs text-text">
                            <span className="text-muted">{t('payment.orderReference', 'Order Reference')}: </span>
                            <span className="font-semibold">{orderCode}</span>
                          </p>
                        )}
                        {(cardPaid ? cardOrder?.amount != null : true) && (
                          <p className="text-sm font-serif font-bold text-gold tabular-nums">
                            {t('payment.totalPaid', 'Total Paid')}:{' '}
                            {cardPaid
                              ? formatKhqrAmount(cardOrder.amount, 'USD')
                              : formatKhqrAmount(
                                  khqr.payment?.amount ?? khqrRaw?.amount,
                                  khqr.payment?.currency ?? khqrRaw?.currency
                                )}
                          </p>
                        )}
                      </div>
                    )}

                    {showKhqrPanel && khqrPhase !== 'success' && (
                      <div className="rounded-[var(--radius-card)] border border-border bg-bg/50 p-4 sm:p-6 space-y-3 text-center flex-1 flex flex-col justify-center">
                        {orderCode && (
                          <p className="text-xs font-semibold text-text">
                            {t('payment.orderReference', 'Order Reference')}: {orderCode}
                          </p>
                        )}
                        <p className="text-[10px] uppercase tracking-wider text-gold font-semibold">
                          {t('payment.nbcBakong', 'National Bank of Cambodia · Bakong')}
                        </p>
                        {khqrPhase === 'expired' || khqrPhase === 'failed' ? (
                          <div className="space-y-3 py-4">
                            <p className="text-base font-serif font-semibold text-text">
                              {t('payment.qrExpired', 'QR Code Expired')}
                            </p>
                            <p className="text-xs text-muted">{khqr.error}</p>
                            <Button variant="gold" size="sm" type="button" onClick={khqr.generateQr}>
                              {t('payment.regenerateQr', 'Regenerate QR')}
                            </Button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-center gap-2 text-[10px] text-muted font-mono">
                              <Clock className="w-3 h-3" aria-hidden />
                              {khqr.countdown}
                            </div>
                            <div
                              ref={khqr.qrHostRef}
                              className="inline-flex p-3 bg-white rounded-lg border border-border shadow-inner mx-auto min-h-[12rem] min-w-[12rem] items-center justify-center"
                            />
                            <p className="text-lg font-serif font-bold text-gold tabular-nums">
                              {formatKhqrAmount(
                                khqr.payment?.amount ?? khqrRaw?.amount,
                                khqr.payment?.currency ?? khqrRaw?.currency
                              )}
                            </p>
                            <p className="text-xs text-muted inline-flex items-center justify-center gap-2">
                              {khqrPhase === 'verifying' ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin text-gold" aria-hidden />
                                  {t('payment.processing', 'Processing payment...')}
                                </>
                              ) : (
                                <>
                                  <span className="inline-block w-2 h-2 rounded-full bg-gold animate-pulse" aria-hidden />
                                  {t('payment.waiting', 'Waiting for payment…')}
                                </>
                              )}
                            </p>
                            <Button
                              variant="outline"
                              size="sm"
                              type="button"
                              className="mx-auto"
                              disabled={khqrPhase === 'verifying'}
                              onClick={() => khqr.checkPaymentStatus?.()}
                            >
                              {t('payment.checkKhqrStatus', "I've paid — check status")}
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-t border-border bg-surface-elevated/80 px-5 sm:px-8 py-4 flex flex-row gap-3">
                <Button
                  variant="outline"
                  size="md"
                  type="button"
                  className="flex-1"
                  onClick={() => {
                    if (cardRedirect) clearCardRedirect();
                    if (paymentSucceeded) {
                      setConfirmOpen(false);
                      return;
                    }
                    if (showKhqrPanel) {
                      khqr.cancelSession?.();
                    }
                    setConfirmOpen(false);
                  }}
                >
                  {t('common.cancel', 'Cancel')}
                </Button>
                {!showCardPanel && (
                  <Button
                    variant="gold"
                    size="md"
                    type="button"
                    className="flex-1"
                    disabled={
                      checkoutLoading ||
                      cardBelowMinimum ||
                      (showKhqrPanel &&
                        !['success', 'expired', 'failed'].includes(khqrPhase) &&
                        khqrPhase !== 'idle')
                    }
                    onClick={
                      paymentSucceeded
                        ? () => {
                            setConfirmOpen(false);
                            navigate('/account?tab=orders');
                          }
                        : showKhqrPanel && (khqrPhase === 'expired' || khqrPhase === 'failed')
                          ? khqr.generateQr
                          : handleConfirm
                    }
                  >
                    {paymentSucceeded
                      ? t('payment.doneViewOrder', 'Done & View Order')
                      : showKhqrPanel && (khqrPhase === 'expired' || khqrPhase === 'failed')
                        ? t('payment.regenerateQr', 'Regenerate QR')
                        : checkoutLoading
                          ? t('dining.placingOrder', 'Placing order…')
                          : t('dining.confirmOrder', 'Confirm order')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
