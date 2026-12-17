/**
 * Booking checkout reads selection from the URL first, then falls back to the draft.
 * Prices and totals are never taken from the URL or localStorage.
 */

import { parseRoomIdsFromSearch } from './bookingRoomWorkflow.js';
import { resortTodayIso } from './dateUtils.js';

export function parseBookingQuery(searchParams) {
  const sp = searchParams instanceof URLSearchParams ? searchParams : new URLSearchParams(searchParams || '');

  const roomIds = parseRoomIdsFromSearch(sp);
  const roomId = roomIds[0] ?? null;

  const promo =
    sp.get('promo') || sp.get('coupon') || sp.get('coupon_code') || sp.get('couponCode') || '';

  const checkIn = sp.get('checkIn') || sp.get('check_in') || '';
  const checkOut = sp.get('checkOut') || sp.get('check_out') || '';
  const branchIdRaw = sp.get('branch_id') || sp.get('branchId') || '';

  const adultsRaw = sp.get('adults');
  const childrenRaw = sp.get('children');
  const stepRaw = sp.get('step');

  const updates = {};
  if (roomIds.length) {
    updates.roomIds = roomIds;
    updates.roomId = roomIds[0];
  } else if (roomId && Number.isFinite(roomId) && roomId > 0) {
    updates.roomId = roomId;
  }
  if (checkIn) updates.checkIn = checkIn;
  if (checkOut) updates.checkOut = checkOut;
  const branchId = Number(branchIdRaw);
  if (branchIdRaw && Number.isFinite(branchId) && branchId > 0) {
    updates.branchId = branchId;
  }
  if (adultsRaw) updates.adults = Math.max(1, Number(adultsRaw) || 1);
  if (childrenRaw !== null && childrenRaw !== '') updates.children = Math.max(0, Number(childrenRaw) || 0);
  if (promo) updates.couponCode = promo.trim();
  if (stepRaw) {
    const s = Number(stepRaw);
    if (s >= 1 && s <= 4) updates.step = s;
  }

  return {
    updates,
    hasUpdates: Object.keys(updates).length > 0,
  };
}

export function validateBookingStay({ roomId, roomIds, checkIn, checkOut, adults, t }) {
  const errors = [];
  const tr = (key, fallback) => (typeof t === 'function' ? t(key, fallback) : fallback);

  const ids = Array.isArray(roomIds) && roomIds.length
    ? roomIds
    : roomId
      ? [roomId]
      : [];

  if (!ids.length) {
    errors.push(tr('errors.selectAccommodation', 'Select an accommodation before continuing.'));
  }
  if (!checkIn || !checkOut) {
    errors.push(tr('errors.datesRequired', 'Check-in and check-out dates are required.'));
  } else {
    const inDate = new Date(`${checkIn}T00:00:00`);
    const outDate = new Date(`${checkOut}T00:00:00`);
    if (Number.isNaN(inDate.getTime()) || Number.isNaN(outDate.getTime())) {
      errors.push(tr('errors.datesInvalid', 'Enter valid check-in and check-out dates.'));
    } else if (outDate <= inDate) {
      errors.push(tr('errors.checkoutAfterCheckin', 'The check-out date must be after the check-in date.'));
    }
  }
  if (!adults || adults < 1) {
    errors.push(tr('errors.adultRequired', 'At least one adult guest is required.'));
  }

  return {
    valid: errors.length === 0,
    errors,
    message: errors[0] || '',
  };
}

/**
 * Mirrors the API's BookingQuoteRequest so we never send a quote request that is bound to 422.
 * `message: null` means "not ready yet" (e.g. branch still resolving from room details) —
 * the UI should stay quiet rather than show an error.
 *
 * @returns {{ ready: boolean, message: string|null }}
 */
export function getBookingQuoteReadiness({ roomIds, branchId, checkIn, checkOut, adults, today, t }) {
  const tr = (key, fallback) => (typeof t === 'function' ? t(key, fallback) : fallback);
  const ids = Array.isArray(roomIds) ? roomIds : [];

  const validation = validateBookingStay({ roomId: ids[0] ?? null, roomIds: ids, checkIn, checkOut, adults, t });
  if (!validation.valid) {
    return { ready: false, message: validation.message || null };
  }

  if (String(checkIn).slice(0, 10) < (today ?? resortTodayIso())) {
    return {
      ready: false,
      message: tr(
        'errors.checkInPast',
        'Your check-in date has passed. Please choose new dates to see the price.'
      ),
    };
  }

  if (!(Number(branchId) > 0)) {
    return { ready: false, message: null };
  }

  return { ready: true, message: null };
}

export function buildBookingReturnPath(searchParams) {
  const qs = searchParams?.toString?.() || '';
  return qs ? `/booking?${qs}` : '/booking';
}

export function buildBookingPath({
  roomId,
  roomIds,
  checkIn,
  checkOut,
  adults,
  children,
  couponCode,
  step,
} = {}) {
  const params = new URLSearchParams();
  const ids = Array.isArray(roomIds) && roomIds.length
    ? [...new Set(roomIds.map((id) => Number(id)).filter((id) => id > 0))]
    : roomId
      ? [Number(roomId)]
      : [];

  if (ids.length === 1) {
    params.set('roomId', String(ids[0]));
  }
  if (ids.length >= 1) {
    params.set('roomIds', ids.join(','));
  }
  if (checkIn) params.set('checkIn', checkIn);
  if (checkOut) params.set('checkOut', checkOut);
  if (adults) params.set('adults', String(adults));
  if (children != null && children !== '') params.set('children', String(children));
  const promo = typeof couponCode === 'string' ? couponCode.trim() : '';
  if (promo) params.set('promo', promo);
  if (step && Number(step) > 1 && Number(step) <= 4) {
    params.set('step', String(step));
  }
  const qs = params.toString();
  return qs ? `/booking?${qs}` : '/booking';
}

export function isBookingAvailabilityError(message) {
  if (!message || typeof message !== 'string') return false;
  return /not available|reserved by another guest/i.test(message);
}
