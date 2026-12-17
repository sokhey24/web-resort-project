import axiosClient from './axiosClient.js';
import { mapCustomerBookingPayload } from '../mapBooking.js';
import {
  clearPendingCheckoutBookingId,
  getPendingCheckoutBookingId,
} from '../../util/checkoutSession.js';
import { resolveStorageUrl } from '../../util/media.js';

function normalizeLookupFolioPdfUrl(data) {
  if (!data || typeof data !== 'object') return null;
  const raw =
    data.folio_pdf_url ??
    data.receipt_url ??
    data.invoice_pdf_url ??
    data.pdf_folio_url ??
    data.receipt_pdf_url ??
    data.folio_url ??
    data.pdf_url ??
    null;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  const resolved = resolveStorageUrl(trimmed);
  if (resolved) return resolved;
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export async function fetchBookingQuote(payload, config = {}) {
  const { data } = await axiosClient.post('customer/booking-quote', payload, config);
  return data?.data ?? data;
}

export async function createBookingRequest(payload, bookingDraft = {}) {
  const body = mapCustomerBookingPayload(payload, bookingDraft);
  const { data } = await axiosClient.post('customer/bookings', body);
  return data?.data ?? data;
}

export async function fetchBooking(bookingId) {
  const { data } = await axiosClient.get(`customer/bookings/${bookingId}`);
  return data?.data ?? data;
}

export async function fetchMyBookings() {
  const { data } = await axiosClient.get('customer/bookings');
  return data?.data ?? data;
}

/** Unpaid website pending bookings for the authenticated guest (checkout holds). */
export async function fetchPendingCheckoutBookings() {
  const { data } = await axiosClient.get('customer/bookings/pending-checkout');
  return data?.data ?? data ?? [];
}

/**
 * Release inventory holds and cancel superseded website pending bookings.
 * Omit booking_id to abandon all pendings (optionally except_booking_id).
 */
export async function abandonServerPendingCheckouts({
  bookingId = null,
  exceptBookingId = null,
  reason = 'Guest released checkout hold',
} = {}) {
  const { data } = await axiosClient.post('customer/bookings/pending-checkout/abandon', {
    ...(bookingId ? { booking_id: Number(bookingId) } : {}),
    ...(exceptBookingId ? { except_booking_id: Number(exceptBookingId) } : {}),
    ...(reason ? { cancellation_reason: reason } : {}),
  });
  return data?.data ?? data;
}

export async function updateBookingRequest(bookingId, payload) {
  const { data } = await axiosClient.put(`customer/bookings/${bookingId}`, payload);
  return data?.data ?? data;
}

/** End inventory hold on a pending unpaid website checkout (idempotent). */
export async function releaseBookingHold(bookingId) {
  const { data } = await axiosClient.post(`customer/bookings/${bookingId}/release-hold`);
  return data?.data ?? data;
}

/**
 * Release hold then cancel pending checkout so the guest can change rooms or re-submit safely.
 * Skips when bookingId matches skipId (same reservation being continued).
 */
export async function abandonPendingCheckoutBooking(
  bookingId,
  { skipId = null, reason = 'Guest updated checkout selection' } = {}
) {
  const id = Number(bookingId);
  if (skipId != null && id > 0 && Number(skipId) === id) {
    return { ok: true, skipped: true };
  }

  try {
    if (id > 0) {
      await abandonServerPendingCheckouts({ bookingId: id, reason });
    } else {
      await abandonServerPendingCheckouts({
        exceptBookingId: skipId != null ? Number(skipId) : null,
        reason,
      });
    }
  } catch {
    return { ok: false };
  }

  if (id > 0 && getPendingCheckoutBookingId() === id) {
    clearPendingCheckoutBookingId();
  } else if (id <= 0) {
    clearPendingCheckoutBookingId();
  }

  return { ok: true };
}

export async function fetchRescheduleQuote(bookingId, payload) {
  const { data } = await axiosClient.post(
    `customer/bookings/${bookingId}/reschedule/quote`,
    payload
  );
  return data?.data ?? data;
}

export async function applyBookingReschedule(bookingId, payload) {
  const { data } = await axiosClient.post(`customer/bookings/${bookingId}/reschedule`, payload);
  return data?.data ?? data;
}

/**
 * Public reservation lookup (no auth). Requires booking_code + email or phone.
 */
export async function lookupBookingByReference({ booking_code, contact }) {
  const { data } = await axiosClient.post('customer/booking/lookup', {
    booking_code,
    contact,
  });
  const row = data?.data ?? data;
  if (!row || typeof row !== 'object') return row;

  return {
    ...row,
    folio_pdf_url: normalizeLookupFolioPdfUrl(row),
  };
}
