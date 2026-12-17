/** Guest-facing labels for booking + payment state on confirmation and payment pages. */

import { bookingIsReconciling, bookingNeedsPayment } from './mapBooking.js';

const BOOKING_STATUS_FALLBACK = {
  pending: 'Awaiting resort confirmation',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
  cancelled: 'Cancelled',
  completed: 'Completed',
};

/** Guest-facing label when backend reports an expired checkout hold. */
export function checkoutHoldStatusLabel(booking, t) {
  if (booking && (booking.isReconciling || bookingIsReconciling(booking.raw))) {
    return t?.('lookup.statusReconciling', 'Under verification') ?? 'Under verification';
  }
  if (!booking || booking.status !== 'pending') {
    return bookingStatusLabel(booking?.status, t);
  }
  if (booking.checkoutHoldExpired) {
    return t?.('confirm.holdExpired', 'Hold expired — check availability again') ?? 'Hold expired — check availability again';
  }
  if (booking.checkoutHoldActive && bookingNeedsPayment(booking)) {
    return t?.('confirm.completingPayment', 'Completing payment') ?? 'Completing payment';
  }
  return bookingStatusLabel(booking.status, t);
}

const PAYMENT_STATUS_FALLBACK = {
  paid: 'Paid in full',
  unpaid: 'Payment required',
  partially_paid: 'Partially paid',
  reconciliation_needed: 'Payment under verification',
};

export function bookingIsInReconciliation(booking) {
  if (!booking) return false;
  return Boolean(
    booking.isReconciling ||
      booking.paymentStatus === 'reconciliation_needed' ||
      bookingIsReconciling(booking.raw)
  );
}

export function bookingStatusLabel(status, t) {
  const key = String(status || 'pending').toLowerCase();
  const fallback = BOOKING_STATUS_FALLBACK[key] || key.replace(/_/g, ' ');
  const i18nKey = `confirm.bookingStatus.${key}`;
  return t?.(i18nKey, fallback) ?? fallback;
}

export function paymentStatusLabel(paymentStatus, t, booking = null) {
  if (bookingIsInReconciliation(booking)) {
    return (
      t?.('confirm.paymentStatus.reconciliation_needed', 'Payment under verification') ??
      PAYMENT_STATUS_FALLBACK.reconciliation_needed
    );
  }
  const key = String(paymentStatus || 'unpaid').toLowerCase();
  if (key === 'unpaid') {
    return t?.('confirm.paymentStatus.pending', 'Payment required') ?? PAYMENT_STATUS_FALLBACK.unpaid;
  }
  const fallback = PAYMENT_STATUS_FALLBACK[key] || key.replace(/_/g, ' ');
  const i18nKey = `confirm.paymentStatus.${key}`;
  return t?.(i18nKey, fallback) ?? fallback;
}
