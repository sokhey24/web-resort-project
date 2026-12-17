import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiErrorMessage } from '../services/api/errors.js';
import {
  createBookingKhqr,
  createFoodOrderKhqr,
  verifyKhqrByMd5,
  verifyKhqrPayment,
} from '../services/api/paymentApi.js';
import { formatCountdown, mountKhqrQr, normalizeKhqrPayment, secondsUntil } from '../util/khqr.js';

const DEFAULT_POLL_MS = 3000;
const MIN_POLL_MS = 2500;
const MAX_POLL_MS = 15_000;
const MAX_TRANSIENT_VERIFY_ERRORS = 12;

/** Keep polling after countdown hits 0 so a late Bakong capture can still settle (aligns with checkout grace UX). */
const LATE_CAPTURE_GRACE_MS = 12_000;

/** Backend statuses that mean Bakong is settling funds (show verifying even on background poll). */
const INTERIM_VERIFY_STATUSES = new Set(['processing', 'settling']);

/** @typedef {'idle'|'generating'|'waiting'|'verifying'|'success'|'reconciliation_needed'|'expired'|'hold_expired'|'failed'|'cancelled'} KhqrPhase */

function verifyResponseNeedsReconciliation(res) {
  if (!res) return false;
  if (res.status === 'reconciliation_needed') return true;
  if (res.needs_reconciliation) return true;
  const data = res.data ?? res.payment;
  if (!data) return false;
  if (data.needs_reconciliation) return true;
  if (data.booking?.needs_reconciliation) return true;
  return false;
}

function isCheckoutHoldExpiredError(err) {
  if (err?.response?.status === 409) return true;
  return /checkout hold has expired/i.test(getApiErrorMessage(err, ''));
}

/**
 * Centralized Bakong KHQR session: QR display, countdown, single-flight verification polling.
 *
 * @param {number|string|null} bookingId — booking checkout (auto-initiates QR when enabled)
 * @param {object} [options]
 * @param {boolean} [options.enabled]
 * @param {string} [options.gateway]
 * @param {(res: object) => void} [options.onPaid]
 * @param {(res: object) => void} [options.onReconciliation]
 * @param {() => void|Promise<void>} [options.onHoldExpired]
 * @param {string|null} [options.holdExpiresAt] — booking inventory hold (ISO)
 * @param {number} [options.pollIntervalMs]
 * @param {object|null} [options.initialPayment] — raw KHQR payload (dining order checkout)
 * @param {number|string|null} [options.foodOrderId] — regenerate QR for an existing food order
 */
export function useKhqrSession(bookingId, options = {}) {
  const {
    enabled = true,
    gateway = 'aba-khqr',
    onPaid,
    onReconciliation,
    onHoldExpired,
    holdExpiresAt = null,
    pollIntervalMs = DEFAULT_POLL_MS,
    initialPayment = null,
    foodOrderId = null,
    qrEmptyLabel = '',
  } = options;

  const [phase, setPhase] = useState(/** @type {KhqrPhase} */ ('idle'));
  const [payment, setPayment] = useState(null);
  const [countdown, setCountdown] = useState('05:00');
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [error, setError] = useState(null);

  const qrHostRef = useRef(null);
  const pollTimeoutRef = useRef(null);
  const timerRef = useRef(null);
  const lateCaptureGraceRef = useRef(null);
  const verifyBusy = useRef(false);
  const stopped = useRef(false);
  const sessionGeneration = useRef(0);
  const pollCountRef = useRef(0);
  const maxPollsRef = useRef(200);
  const transientErrorsRef = useRef(0);
  const phaseRef = useRef(/** @type {KhqrPhase} */ ('idle'));
  phaseRef.current = phase;
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const onReconciliationRef = useRef(onReconciliation);
  onReconciliationRef.current = onReconciliation;
  // The gateway is only a label on the payment row (the QR itself is universal Bakong KHQR).
  // Keep it in a ref so a changed value can never re-run the session effect and mint a second QR.
  const gatewayRef = useRef(gateway);
  gatewayRef.current = gateway;

  const qrEmptyLabelRef = useRef(qrEmptyLabel);
  qrEmptyLabelRef.current = qrEmptyLabel;

  const onHoldExpiredRef = useRef(onHoldExpired);
  onHoldExpiredRef.current = onHoldExpired;
  const holdExpiresAtRef = useRef(holdExpiresAt);
  holdExpiresAtRef.current = holdExpiresAt;

  const cleanup = useCallback(() => {
    stopped.current = true;
    sessionGeneration.current += 1;
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (lateCaptureGraceRef.current) {
      clearTimeout(lateCaptureGraceRef.current);
      lateCaptureGraceRef.current = null;
    }
    verifyBusy.current = false;
    pollCountRef.current = 0;
    transientErrorsRef.current = 0;
  }, []);

  const stopAsHoldExpired = useCallback(() => {
    if (phaseRef.current === 'hold_expired' || phaseRef.current === 'success') return;
    cleanup();
    Promise.resolve(onHoldExpiredRef.current?.()).finally(() => {
      setPhase('hold_expired');
    });
  }, [cleanup]);

  const startTimer = useCallback(
    (seconds, onExpire) => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (lateCaptureGraceRef.current) {
        clearTimeout(lateCaptureGraceRef.current);
        lateCaptureGraceRef.current = null;
      }
      let remaining = Math.max(0, Number(seconds) || 300);
      let expiredFired = false;
      const tick = () => {
        setSecondsLeft(remaining);
        setCountdown(formatCountdown(remaining));
        if (remaining <= 0) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          if (!expiredFired) {
            expiredFired = true;
            // Do not stop polling yet — give Bakong a short late-capture window.
            const generation = sessionGeneration.current;
            lateCaptureGraceRef.current = setTimeout(() => {
              lateCaptureGraceRef.current = null;
              if (generation !== sessionGeneration.current || stopped.current) return;
              cleanup();
              Promise.resolve(onExpire?.()).finally(() => {
                setPhase('hold_expired');
              });
            }, LATE_CAPTURE_GRACE_MS);
          }
          return;
        }
        remaining -= 1;
      };
      tick();
      timerRef.current = setInterval(tick, 1000);
    },
    [cleanup]
  );

  const nextPollDelayMs = useCallback(() => {
    const errs = transientErrorsRef.current;
    if (errs <= 0) return pollIntervalMs;
    const scaled = pollIntervalMs * 1.4 ** Math.min(errs, 6);
    return Math.min(MAX_POLL_MS, Math.max(MIN_POLL_MS, Math.round(scaled)));
  }, [pollIntervalMs]);

  const schedulePoll = useCallback(
    (pay, generation, delayMs) => {
      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current);
        pollTimeoutRef.current = null;
      }
      const wait = typeof delayMs === 'number' ? delayMs : nextPollDelayMs();
      pollTimeoutRef.current = setTimeout(() => {
        if (stopped.current || generation !== sessionGeneration.current) return;
        verifyOnce(pay, generation, false);
      }, wait);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nextPollDelayMs]
  );

  const verifyOnce = useCallback(
    async (pay, generation, isManualTrigger = false) => {
      if (stopped.current || generation !== sessionGeneration.current || verifyBusy.current || !pay) {
        return;
      }
      verifyBusy.current = true;
      const isBackgroundPoll = !isManualTrigger;
      if (!isBackgroundPoll) {
        setPhase('verifying');
      }

      try {
        const res = pay.khqrMd5
          ? await verifyKhqrByMd5(pay.khqrMd5)
          : await verifyKhqrPayment(pay.id);

        if (stopped.current || generation !== sessionGeneration.current) return;

        if (res?.status === 'reconciliation_needed' || verifyResponseNeedsReconciliation(res)) {
          cleanup();
          setPhase('reconciliation_needed');
          onReconciliationRef.current?.(res);
          return;
        }

        if (res?.paid) {
          cleanup();
          setPhase('success');
          onPaidRef.current?.(res);
          return;
        }

        pollCountRef.current += 1;
        if (pollCountRef.current >= maxPollsRef.current) {
          cleanup();
          setPhase('expired');
          setError('Payment verification timed out. Generate a new QR code or contact concierge.');
          return;
        }

        if (res?.status === 'api_error') {
          transientErrorsRef.current += 1;
          if (transientErrorsRef.current >= MAX_TRANSIENT_VERIFY_ERRORS) {
            cleanup();
            setPhase('failed');
            setError(res?.message || 'Could not reach Bakong. Please try again or use card payment.');
            return;
          }
          setError(res?.message || 'Could not reach Bakong. Retrying…');
          setPhase('waiting');
          schedulePoll(pay, generation);
          return;
        }

        transientErrorsRef.current = 0;

        if (['expired', 'failed', 'invalid'].includes(res?.status)) {
          if (verifyResponseNeedsReconciliation(res)) {
            cleanup();
            setPhase('reconciliation_needed');
            onReconciliationRef.current?.(res);
            return;
          }
          cleanup();
          setPhase(res?.status === 'failed' ? 'failed' : 'expired');
          setError(res?.message || 'This payment session has ended.');
          return;
        }

        if (INTERIM_VERIFY_STATUSES.has(res?.status)) {
          setPhase('verifying');
        } else {
          setPhase('waiting');
        }

        schedulePoll(pay, generation);
      } catch (err) {
        if (stopped.current || generation !== sessionGeneration.current) return;
        const body = err?.response?.data;
        if (isCheckoutHoldExpiredError(err)) {
          stopAsHoldExpired();
          return;
        }
        if (body?.status === 'invalid') {
          cleanup();
          setPhase('expired');
          setError(body.message || 'This payment reference is not recognised.');
          return;
        }
        transientErrorsRef.current += 1;
        if (transientErrorsRef.current >= MAX_TRANSIENT_VERIFY_ERRORS) {
          cleanup();
          setPhase('failed');
          setError(
            body?.status === 'api_error'
              ? body.message || 'Could not reach Bakong. Please try again or use card payment.'
              : getApiErrorMessage(err, 'Payment verification failed. Please try again.')
          );
          return;
        }
        setError(
          body?.status === 'api_error'
            ? body.message || 'Could not reach Bakong. Retrying…'
            : getApiErrorMessage(err)
        );
        setPhase('waiting');
        schedulePoll(pay, generation);
      } finally {
        verifyBusy.current = false;
      }
    },
    [cleanup, schedulePoll, stopAsHoldExpired]
  );

  const startPoll = useCallback(
    (pay) => {
      stopped.current = false;
      const generation = sessionGeneration.current;
      verifyOnce(pay, generation, false);
    },
    [verifyOnce]
  );

  const checkPaymentStatus = useCallback(() => {
    const pay = payment;
    if (!pay || stopped.current) return;
    if (phase !== 'waiting' && phase !== 'verifying') return;
    verifyOnce(pay, sessionGeneration.current, true);
  }, [payment, phase, verifyOnce]);

  /** Re-sync the countdown when the booking's hold_expires_at changes (e.g. after a reload). */
  const syncHoldExpiry = useCallback(
    (iso) => {
      if (stopped.current || !iso) return;
      if (!['waiting', 'verifying'].includes(phaseRef.current)) return;
      const secs = secondsUntil(iso);
      if (secs <= 0) {
        stopAsHoldExpired();
        return;
      }
      startTimer(secs, () => onHoldExpiredRef.current?.());
    },
    [startTimer, stopAsHoldExpired]
  );

  const beginSession = useCallback(
    (raw) => {
      const normalized = normalizeKhqrPayment(raw);
      const hasQr =
        normalized?.qrPayload ||
        (normalized?.qrSvg && String(normalized.qrSvg).includes('<svg'));

      if (!normalized || !hasQr) {
        setError('Unable to generate payment QR code. Please try again.');
        setPhase('failed');
        return null;
      }

      sessionGeneration.current += 1;
      stopped.current = false;

      setPayment(normalized);
      setError(null);
      setPhase('waiting');
      requestAnimationFrame(() =>
        mountKhqrQr(qrHostRef.current, normalized, { emptyLabel: qrEmptyLabelRef.current })
      );
      // Prefer the server-computed remaining seconds: deriving it from an ISO timestamp
      // with the browser clock makes a skewed device hide a fresh QR immediately.
      const serverSeconds = Number(normalized.secondsRemaining);
      const holdIso = normalized.holdExpiresAt || holdExpiresAtRef.current;
      let timerSeconds = Number.isFinite(serverSeconds) && serverSeconds > 0
        ? serverSeconds
        : holdIso
          ? secondsUntil(holdIso)
          : 300;
      const holdOnlySecs = holdIso ? secondsUntil(holdIso) : null;
      if (holdOnlySecs != null && holdOnlySecs > 0) {
        timerSeconds = Math.min(timerSeconds, holdOnlySecs);
      }
      const pollWindowSecs = timerSeconds + Math.ceil(LATE_CAPTURE_GRACE_MS / 1000) + 45;
      maxPollsRef.current = Math.max(24, Math.ceil(pollWindowSecs / (pollIntervalMs / 1000)));
      pollCountRef.current = 0;
      transientErrorsRef.current = 0;
      startTimer(timerSeconds, () => onHoldExpiredRef.current?.());
      startPoll(normalized);
      return normalized;
    },
    [pollIntervalMs, startPoll, startTimer]
  );

  const generateQr = useCallback(async () => {
    cleanup();
    stopped.current = false;
    setPhase('generating');
    setError(null);
    setPayment(null);

    try {
      let raw;
      if (foodOrderId) {
        raw = await createFoodOrderKhqr(foodOrderId, gateway);
      } else if (bookingId) {
        raw = await createBookingKhqr(bookingId, gatewayRef.current);
      } else {
        setPhase('failed');
        setError('Nothing to pay for.');
        return;
      }
      beginSession(raw);
    } catch (err) {
      if (!foodOrderId && isCheckoutHoldExpiredError(err)) {
        stopAsHoldExpired();
        return;
      }
      setPhase('failed');
      setError(getApiErrorMessage(err, 'Unable to generate payment QR code.'));
    }
  }, [beginSession, bookingId, cleanup, foodOrderId, gateway, stopAsHoldExpired]);

  const cancelSession = useCallback(() => {
    cleanup();
    setPhase('cancelled');
  }, [cleanup]);

  useEffect(() => {
    if (initialPayment && enabled) {
      cleanup();
      stopped.current = false;
      beginSession(initialPayment);
      return () => {
        cleanup();
      };
    }
    return undefined;
  }, [initialPayment, enabled, beginSession, cleanup]);

  useEffect(() => {
    if (initialPayment || !enabled || !bookingId) {
      if (!initialPayment && !bookingId) {
        cleanup();
        setPhase('idle');
      }
      return undefined;
    }

    let cancelled = false;
    (async () => {
      cleanup();
      stopped.current = false;
      setPhase('generating');
      setError(null);
      setPayment(null);
      try {
        const raw = await createBookingKhqr(bookingId, gatewayRef.current);
        if (!cancelled) beginSession(raw);
      } catch (err) {
        if (cancelled) return;
        if (isCheckoutHoldExpiredError(err)) {
          stopAsHoldExpired();
          return;
        }
        setPhase('failed');
        setError(getApiErrorMessage(err, 'Unable to generate payment QR code.'));
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [bookingId, enabled, beginSession, cleanup, initialPayment, stopAsHoldExpired]);

  // Runs after every commit: the host element can be (re)attached by the consumer at any
  // time (phase switches, conditional layout), so repaint whenever it is empty.
  useEffect(() => {
    const host = qrHostRef.current;
    if (!host) return;
    if (!payment) {
      // Never leave a stale code on screen while a replacement is being generated.
      if (host.childElementCount > 0) host.innerHTML = '';
      return;
    }
    if (
      phase === 'idle' ||
      phase === 'generating' ||
      phase === 'success' ||
      phase === 'reconciliation_needed' ||
      phase === 'cancelled'
    ) {
      return;
    }
    if (host.childElementCount === 0) {
      mountKhqrQr(host, payment, { emptyLabel: qrEmptyLabelRef.current });
    }
  });

  return {
    phase,
    /** @deprecated use phase === 'success' */
    paid: phase === 'success',
    payment,
    countdown,
    secondsLeft,
    error,
    qrHostRef,
    generateQr,
    cancelSession,
    checkPaymentStatus,
    cleanup,
    syncHoldExpiry,
  };
}
