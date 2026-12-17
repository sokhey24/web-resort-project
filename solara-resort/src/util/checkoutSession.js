/** Website checkout: pending booking created at Step 3 (server hold), not the local draft. */

export const PENDING_CHECKOUT_BOOKING_KEY = 'solara_pending_checkout_booking_id';

export function getPendingCheckoutBookingId() {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_BOOKING_KEY);
    const id = Number(raw);
    return id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function setPendingCheckoutBookingId(bookingId) {
  try {
    const id = Number(bookingId);
    if (id > 0) {
      sessionStorage.setItem(PENDING_CHECKOUT_BOOKING_KEY, String(id));
    } else {
      sessionStorage.removeItem(PENDING_CHECKOUT_BOOKING_KEY);
    }
  } catch {
    // ignore
  }
}

export function clearPendingCheckoutBookingId() {
  setPendingCheckoutBookingId(null);
}
