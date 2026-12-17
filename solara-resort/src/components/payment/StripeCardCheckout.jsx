import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { Info, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { ErrorState } from '../ui/ErrorState.jsx';
import {
  createFoodOrderStripePaymentIntent,
  createStripePaymentIntent,
  syncStripePayment,
} from '../../services/api/paymentApi.js';
import { getApiErrorMessage } from '../../services/api/errors.js';

const envPublishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '';

/** Stripe's smallest card charge per currency (major units). Mirrors StripePaymentService. */
const CARD_MINIMUMS = { USD: 0.5, EUR: 0.5, GBP: 0.3, JPY: 50 };

const PENDING_PAYMENT_PREFIX = 'solara_stripe_payment:';

const stripeLoaders = new Map();
// StrictMode mounts effects twice; share one in-flight intent request per client request id.
const intentRequests = new Map();

function requestIntent({ bookingApiId, foodOrderId }, requestId) {
  if (!intentRequests.has(requestId)) {
    const create = foodOrderId
      ? createFoodOrderStripePaymentIntent(foodOrderId, requestId)
      : createStripePaymentIntent(bookingApiId, requestId);
    const pending = create.finally(() => {
      intentRequests.delete(requestId);
    });
    intentRequests.set(requestId, pending);
  }
  return intentRequests.get(requestId);
}

function stripeFor(key) {
  if (!key) return null;
  if (!stripeLoaders.has(key)) stripeLoaders.set(key, loadStripe(key));
  return stripeLoaders.get(key);
}

function newRequestId(targetKey) {
  return `stripe-${targetKey}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function intentIdFromSecret(clientSecret) {
  return String(clientSecret || '').split('_secret_')[0] || '';
}

/** Remembers which payment row an intent belongs to across a 3D Secure redirect. */
function rememberPayment(intentId, paymentDbId) {
  if (!intentId || !paymentDbId) return;
  try {
    sessionStorage.setItem(PENDING_PAYMENT_PREFIX + intentId, String(paymentDbId));
  } catch {
    // Private mode: the webhook still settles the payment.
  }
}

function recallPayment(intentId) {
  try {
    const value = sessionStorage.getItem(PENDING_PAYMENT_PREFIX + intentId);
    sessionStorage.removeItem(PENDING_PAYMENT_PREFIX + intentId);
    return value;
  } catch {
    return null;
  }
}

export function isBelowCardMinimum(amount, currency) {
  const minimum = CARD_MINIMUMS[String(currency || 'USD').toUpperCase()];
  const value = Number(amount);
  return minimum != null && Number.isFinite(value) && value > 0 && value < minimum;
}

export const STRIPE_REDIRECT_PARAMS = ['payment_intent', 'payment_intent_client_secret', 'redirect_status'];

/** Card return URL: current page plus `returnParams`, no stale Stripe redirect params. */
function buildReturnUrl(returnParams) {
  const url = new URL(window.location.href);
  STRIPE_REDIRECT_PARAMS.forEach((key) => url.searchParams.delete(key));
  Object.entries(returnParams).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  return url.toString();
}

function CheckoutForm({ paymentDbId, clientSecret, returnParams, onPaid, onFailed, t }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stripe || !elements || submitting) return;

    setSubmitting(true);
    setMessage('');
    rememberPayment(intentIdFromSecret(clientSecret), paymentDbId);

    // 3D Secure usually completes in Stripe's modal; return_url covers banks that redirect.
    const { error } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: { return_url: buildReturnUrl(returnParams) },
    });

    if (error) {
      // Declines keep the intent usable: the guest can correct the card and resubmit.
      setMessage(error.message || t('payment.cardFailed', 'Card payment failed.'));
      setSubmitting(false);
      return;
    }

    try {
      const sync = await syncStripePayment(paymentDbId);
      if (sync.paid) {
        onPaid?.();
        return;
      }
      if (sync.status === 'failed') {
        onFailed?.(sync.message || t('payment.cardFailed', 'Card payment failed.'));
        return;
      }
      setMessage(sync.message || t('payment.cardPending', 'Payment is processing…'));
    } catch (err) {
      setMessage(getApiErrorMessage(err, t('payment.cardPending', 'Payment is processing…')));
    }
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-left max-w-md mx-auto">
      <PaymentElement />
      {message && (
        <p role="alert" className="text-xs text-rose-400">
          {message}
        </p>
      )}
      <Button type="submit" variant="gold" className="w-full" disabled={!stripe || !elements || submitting}>
        {submitting ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t('payment.processing', 'Processing…')}
          </span>
        ) : (
          t('payment.payWithCard', 'Pay with card')
        )}
      </Button>
    </form>
  );
}

const BOOKING_RETURN_PARAMS = { channel: 'card' };

/**
 * @param {object} props
 * @param {string|number} [props.bookingApiId] booking to pay (room checkout)
 * @param {string|number} [props.foodOrderId] food order to pay instead of a booking
 * @param {Record<string, string|number>} [props.returnParams] query params kept on the 3D Secure return URL
 * @param {number} props.amount
 * @param {string} props.currency
 * @param {() => void} props.onPaid
 * @param {() => void} [props.onUseKhqr] switch the page to KHQR (micro-amounts, failures)
 * @param {{ intentId: string, redirectStatus: string } | null} [props.redirectReturn] Stripe redirect params
 * @param {() => void} [props.onRedirectHandled] strip the redirect params from the URL
 * @param {(key: string, fallback?: string) => string} props.t
 */
export default function StripeCardCheckout({
  bookingApiId = null,
  foodOrderId = null,
  returnParams = BOOKING_RETURN_PARAMS,
  amount,
  currency,
  onPaid,
  onUseKhqr,
  redirectReturn = null,
  onRedirectHandled,
  t,
}) {
  const targetKey = foodOrderId ? `food-${foodOrderId}` : bookingApiId;
  const [clientSecret, setClientSecret] = useState('');
  const [paymentDbId, setPaymentDbId] = useState(null);
  const [intentAmount, setIntentAmount] = useState(null);
  const [publishableKey, setPublishableKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(Boolean(redirectReturn));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestIdRef = useRef(newRequestId(targetKey));
  const bookingRef = useRef(targetKey);
  const activeRef = useRef(true);
  const redirectHandledRef = useRef(false);
  const settledRef = useRef(false);
  // Request id whose intent is on screen: parent re-renders must not request it again.
  const loadedRequestIdRef = useRef(null);

  const belowMinimum = isBelowCardMinimum(amount, currency);

  // The key must come from the same Stripe account as the server's secret key, so the
  // server-provided key wins over the build-time one.
  const stripePromise = useMemo(() => stripeFor(publishableKey), [publishableKey]);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const resetIntent = useCallback(() => {
    requestIdRef.current = newRequestId(targetKey);
    setClientSecret('');
    setPaymentDbId(null);
  }, [targetKey]);

  const init = useCallback(async () => {
    if (!targetKey || belowMinimum || settledRef.current) return;
    const requestId = requestIdRef.current;
    // Ignore responses for a request id that Retry / a failure / a booking change replaced.
    const isCurrent = () => activeRef.current && requestId === requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const data = await requestIntent({ bookingApiId, foodOrderId }, requestId);
      if (!isCurrent()) return;
      setPublishableKey(data.publishable_key || envPublishableKey);
      setClientSecret(data.client_secret || '');
      setPaymentDbId(data.id);
      setIntentAmount(data.amount ?? null);
      if (data.client_secret) {
        loadedRequestIdRef.current = requestId;
      } else {
        setError(t('payment.stripeUnavailable', 'Card checkout is not available.'));
      }
    } catch (err) {
      if (!isCurrent()) return;
      const stripeField = err?.response?.data?.errors?.stripe?.[0];
      setError(
        stripeField ||
          getApiErrorMessage(err, t('payment.stripeLoadFailed', 'Unable to start card payment.'))
      );
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [targetKey, bookingApiId, foodOrderId, belowMinimum, t]);

  const retry = useCallback(() => {
    resetIntent();
    setNotice('');
    void init();
  }, [init, resetIntent]);

  // A failed confirmation retires the intent server-side; start over with a fresh one.
  const handleFailed = useCallback(
    (message) => {
      resetIntent();
      setNotice(message);
      void init();
    },
    [init, resetIntent]
  );

  // New booking / order: forget the previous intent (a ref check, so StrictMode re-runs keep one request id).
  useEffect(() => {
    if (bookingRef.current === targetKey) return;
    bookingRef.current = targetKey;
    settledRef.current = false;
    resetIntent();
    setError('');
    setNotice('');
  }, [targetKey, resetIntent]);

  useEffect(() => {
    if (redirectReturn) return;
    if (loadedRequestIdRef.current === requestIdRef.current) return;
    void init();
  }, [init, redirectReturn]);

  const settle = useCallback(() => {
    settledRef.current = true;
    onRedirectHandled?.();
    onPaid?.();
  }, [onPaid, onRedirectHandled]);

  // Returning from a 3D Secure / bank redirect: settle server-side before showing any form.
  useEffect(() => {
    if (!redirectReturn || redirectHandledRef.current) return;
    redirectHandledRef.current = true;

    const { intentId, redirectStatus } = redirectReturn;
    const storedPaymentId = recallPayment(intentId);

    (async () => {
      setVerifying(true);
      try {
        if (storedPaymentId) {
          const sync = await syncStripePayment(storedPaymentId);
          if (sync.paid) {
            settle();
            return;
          }
          if (sync.status !== 'failed' && redirectStatus !== 'failed') {
            setNotice(sync.message || t('payment.cardPending', 'Payment is processing…'));
          } else {
            setNotice(t('payment.cardAuthFailed', 'Card authentication was not completed. Please try again.'));
          }
        } else if (redirectStatus === 'succeeded') {
          // Different tab or cleared storage: the webhook settles it; refresh the booking.
          settle();
          return;
        } else {
          setNotice(t('payment.cardAuthFailed', 'Card authentication was not completed. Please try again.'));
        }
      } catch (err) {
        setNotice(getApiErrorMessage(err, t('payment.cardPending', 'Payment is processing…')));
      }
      if (!activeRef.current) return;
      setVerifying(false);
      resetIntent();
      // Clearing the redirect params re-runs the init effect with the fresh request id.
      if (onRedirectHandled) onRedirectHandled();
      else void init();
    })();
  }, [init, onRedirectHandled, redirectReturn, resetIntent, settle, t]);

  if (belowMinimum) {
    return (
      <div className="max-w-md mx-auto p-5 rounded-[var(--radius-card)] border border-amber-500/30 bg-amber-500/10 text-left space-y-3">
        <p className="flex items-start gap-2 text-sm text-text">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" aria-hidden />
          <span>
            {t(
              'payment.cardMinimumNotice',
              'Card payments require a minimum of $0.50 USD. For smaller amounts, please pay with KHQR (Bakong).'
            )}
          </span>
        </p>
        {onUseKhqr && (
          <Button variant="gold" className="w-full" onClick={onUseKhqr}>
            {t('payment.useKhqrInstead', 'Pay with KHQR instead')}
          </Button>
        )}
      </div>
    );
  }

  if (verifying) {
    return (
      <div className="py-12 flex flex-col items-center gap-3 text-muted" role="status">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
        <p className="text-sm">{t('payment.verifyingCard', 'Confirming your card payment…')}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="py-12 flex flex-col items-center gap-3 text-muted" role="status">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
        <p className="text-sm">{t('payment.preparingCard', 'Preparing secure checkout…')}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        <ErrorState message={error} onRetry={retry} />
        {onUseKhqr && (
          <div className="text-center">
            <button
              type="button"
              onClick={onUseKhqr}
              className="text-xs text-gold underline cursor-pointer"
            >
              {t('payment.useKhqrInstead', 'Pay with KHQR instead')}
            </button>
          </div>
        )}
      </div>
    );
  }

  if (clientSecret && !stripePromise) {
    return (
      <p className="text-sm text-muted py-6">
        {t('payment.stripeNotConfigured', 'Card payments are not configured for this environment.')}
      </p>
    );
  }

  if (!clientSecret) {
    return null;
  }

  const options = { clientSecret, appearance: { theme: 'night', labels: 'floating' } };

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted text-center">
        {t('payment.cardAmount', 'Amount')}:{' '}
        <span className="text-gold font-semibold">
          {Number(intentAmount ?? amount).toFixed(2)} {String(currency || 'USD').toUpperCase()}
        </span>
      </p>
      {notice && (
        <p role="alert" className="text-xs text-amber-400 text-center">
          {notice}
        </p>
      )}
      <Elements key={`${publishableKey}:${clientSecret}`} stripe={stripePromise} options={options}>
        <CheckoutForm
          paymentDbId={paymentDbId}
          clientSecret={clientSecret}
          returnParams={returnParams}
          onPaid={settle}
          onFailed={handleFailed}
          t={t}
        />
      </Elements>
    </div>
  );
}
