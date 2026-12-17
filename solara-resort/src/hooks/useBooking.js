import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { getApiErrorMessage, getValidationFieldErrors, tCurrent } from '../services/api/errors.js';
import {
  createBookingRequest,
  fetchBooking,
  fetchBookingQuote,
  fetchMyBookings,
} from '../services/api/bookingApi.js';
import { mapBookingFromApi, mapQuoteToSummary, withResortStayDatetimes } from '../util/mapBooking.js';
import { parseRoomAvailabilityFromError } from '../util/bookingAvailability.js';
import { getBookingQuoteReadiness, isBookingAvailabilityError } from '../util/bookingSelection.js';
import { roomIdsFromSortKey } from '../util/roomIds.js';

function isRequestAborted(error) {
  return (
    axios.isCancel(error) ||
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError'
  );
}

function buildQuotePayload({
  roomIds,
  branchId,
  checkIn,
  checkOut,
  adults,
  children,
  couponCode,
  arrivalTime,
}) {
  const code = typeof couponCode === 'string' ? couponCode.trim() : '';
  const branchNum = Number(branchId);
  return withResortStayDatetimes(
    {
      room_ids: roomIds,
      check_in: checkIn,
      check_out: checkOut,
      adults: adults ?? 1,
      children: children ?? 0,
      ...(branchNum > 0 ? { branch_id: branchNum } : {}),
      ...(code ? { coupon_code: code } : {}),
    },
    { checkIn, checkOut, arrivalTime }
  );
}

async function loadBookingQuoteSummary(payload, config = {}) {
  const data = await fetchBookingQuote(payload, config);
  return mapQuoteToSummary(data);
}

function quoteReadiness(stay) {
  return getBookingQuoteReadiness({ ...stay, t: tCurrent });
}

function quoteFailureMessage(err) {
  if (err?.response?.status === 422) {
    const fieldErrors = getValidationFieldErrors(err);
    const first = fieldErrors && Object.values(fieldErrors).find(Boolean);
    if (first) return Array.isArray(first) ? first[0] : String(first);
  }
  return getApiErrorMessage(err, 'Unable to price this stay. Please adjust dates or room.');
}

export function useBookingQuote({
  roomIdsKey = '',
  branchId,
  checkIn,
  checkOut,
  adults,
  children,
  couponCode,
  arrivalTime,
}) {
  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [roomAvailability, setRoomAvailability] = useState(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const fetchGenerationRef = useRef(0);
  /** Last payload that was priced (or rejected) — identical re-renders must not re-request. */
  const settledPayloadKeyRef = useRef(null);
  const lastNonceRef = useRef(0);

  const couponTrimmed = typeof couponCode === 'string' ? couponCode.trim() : '';
  // Draft and room details may report the same branch as "5" vs 5; key effects on the number.
  const branchNum = Number(branchId) > 0 ? Number(branchId) : 0;

  const refetch = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const roomIds = roomIdsFromSortKey(roomIdsKey);
    const stay = { roomIds, branchId: branchNum, checkIn, checkOut, adults };

    const readiness = quoteReadiness(stay);
    if (!readiness.ready) {
      settledPayloadKeyRef.current = null;
      setQuote(null);
      setError(readiness.message);
      setRoomAvailability(null);
      setLoading(false);
      return undefined;
    }

    const payload = buildQuotePayload({
      roomIds,
      branchId: branchNum,
      checkIn,
      checkOut,
      adults,
      children,
      couponCode: couponTrimmed,
      arrivalTime,
    });
    const payloadKey = JSON.stringify(payload);
    const forced = refreshNonce !== lastNonceRef.current;
    lastNonceRef.current = refreshNonce;
    if (!forced && payloadKey === settledPayloadKeyRef.current) {
      return undefined;
    }

    const myGeneration = ++fetchGenerationRef.current;
    const abortRef = { current: null };

    const timer = setTimeout(async () => {
      // Re-check at fire time: the resort day can roll over while the debounce is pending.
      const late = quoteReadiness(stay);
      if (!late.ready) {
        setQuote(null);
        setError(late.message);
        setLoading(false);
        return;
      }

      abortRef.current = new AbortController();
      setLoading(true);
      setError(null);
      setRoomAvailability(null);
      // Keep the previous quote visible while recalculating (inline loader in summary drawer).

      try {
        const summary = await loadBookingQuoteSummary(payload, { signal: abortRef.current.signal });
        if (myGeneration !== fetchGenerationRef.current) {
          return;
        }
        settledPayloadKeyRef.current = payloadKey;
        setQuote(summary);
        setRoomAvailability(null);
      } catch (err) {
        if (myGeneration !== fetchGenerationRef.current || isRequestAborted(err)) {
          return;
        }
        // A 422 for this exact payload will not change on retry; wait for the guest to edit the stay.
        if (err?.response?.status === 422) {
          settledPayloadKeyRef.current = payloadKey;
        }
        setQuote(null);
        setError(quoteFailureMessage(err));
        setRoomAvailability(parseRoomAvailabilityFromError(err));
      } finally {
        if (myGeneration === fetchGenerationRef.current) {
          setLoading(false);
        }
      }
    }, forced ? 0 : 350);

    return () => {
      fetchGenerationRef.current += 1;
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [
    roomIdsKey,
    branchNum,
    checkIn,
    checkOut,
    adults,
    children,
    couponTrimmed,
    arrivalTime,
    refreshNonce,
  ]);

  const fetchQuoteNow = useCallback(async () => {
    const roomIds = roomIdsFromSortKey(roomIdsKey);
    const readiness = quoteReadiness({
      roomIds,
      branchId: branchNum,
      checkIn,
      checkOut,
      adults,
    });
    if (!readiness.ready) {
      setError(
        readiness.message ??
          tCurrent('booking.quoteLoading', 'Calculating your stay total…')
      );
      setQuote(null);
      setRoomAvailability(null);
      return null;
    }

    const payload = buildQuotePayload({
      roomIds,
      branchId: branchNum,
      checkIn,
      checkOut,
      adults,
      children,
      couponCode: couponTrimmed,
      arrivalTime,
    });

    setLoading(true);
    setError(null);
    setRoomAvailability(null);
    try {
      const summary = await loadBookingQuoteSummary(payload);
      setQuote(summary);
      return summary;
    } catch (err) {
      if (isRequestAborted(err)) {
        return null;
      }
      setQuote(null);
      setError(quoteFailureMessage(err));
      setRoomAvailability(parseRoomAvailabilityFromError(err));
      return null;
    } finally {
      setLoading(false);
    }
  }, [
    roomIdsKey,
    branchNum,
    checkIn,
    checkOut,
    adults,
    children,
    couponTrimmed,
    arrivalTime,
  ]);

  return {
    quote,
    loading,
    quoteLoading: loading,
    error,
    roomAvailability,
    refetch,
    fetchQuoteNow,
  };
}

export function useBookingDetail(bookingId, { enabled = true } = {}) {
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(Boolean(enabled && bookingId));
  const [error, setError] = useState(null);
  // Only the newest request may write state, so a slow poll cannot overwrite fresher data
  // (e.g. a stale "pending" landing after the post-payment reload saw "paid").
  const requestSeq = useRef(0);
  // Separate counter for `loading`: a silent poll must never strand an explicit reload's spinner.
  const loadingSeq = useRef(0);
  const silentInFlight = useRef(false);

  /**
   * @param {{ silent?: boolean }} [options] silent: background poll that never toggles
   *   `loading` and keeps the current booking on failure. Also accepts a click event (onRetry).
   */
  const reload = useCallback(async (options) => {
    const silent = options?.silent === true;
    if (!bookingId) {
      if (!silent) {
        setBooking(null);
        setLoading(false);
      }
      return null;
    }
    if (silent && silentInFlight.current) return null;

    const seq = ++requestSeq.current;
    const loadSeq = silent ? null : ++loadingSeq.current;
    if (silent) {
      silentInFlight.current = true;
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const row = await fetchBooking(bookingId);
      const mapped = mapBookingFromApi(row);
      if (seq === requestSeq.current) setBooking(mapped);
      return mapped;
    } catch (err) {
      if (!silent && seq === requestSeq.current) {
        setBooking(null);
        setError(getApiErrorMessage(err));
      }
      return null;
    } finally {
      if (silent) silentInFlight.current = false;
      else if (loadSeq === loadingSeq.current) setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (!enabled || !bookingId) {
      setLoading(false);
      return;
    }
    reload();
  }, [enabled, bookingId, reload]);

  return { booking, loading, error, reload };
}

export function useCreateBooking() {
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState('idle');
  const inFlight = useRef(false);

  const createBooking = useCallback(async (payload) => {
    if (inFlight.current) {
      return {
        ok: false,
        error: tCurrent('errors.reservationInFlight', 'A reservation is already being saved.'),
      };
    }
    inFlight.current = true;
    setSubmitting(true);
    setSubmitPhase('submitting');
    try {
      const row = await createBookingRequest(payload);
      setSubmitPhase('success');
      return { ok: true, booking: mapBookingFromApi(row) };
    } catch (err) {
      setSubmitPhase('error');
      const message = getApiErrorMessage(
        err,
        tCurrent('errors.reservationSaveFailed', 'Unable to save your reservation.')
      );
      return {
        ok: false,
        error: message,
        availabilityChanged: isBookingAvailabilityError(message),
        roomAvailability: parseRoomAvailabilityFromError(err),
      };
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }, []);

  const resetSubmitPhase = useCallback(() => {
    setSubmitPhase('idle');
  }, []);

  return { createBooking, submitting, submitPhase, resetSubmitPhase };
}

export async function loadMyBookingsMapped() {
  const rows = await fetchMyBookings();
  const list = Array.isArray(rows) ? rows : [];
  return list.map(mapBookingFromApi).filter(Boolean);
}
