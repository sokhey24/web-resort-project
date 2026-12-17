/** Booking statuses that may receive restaurant folio (room charge) orders. */
export const CHARGE_TO_ROOM_ELIGIBLE_STATUSES = new Set(['confirmed', 'checked_in']);

/**
 * Numeric primary key for API `booking_id` — never the guest-facing confirmation code.
 * @returns {number|null}
 */
export function resolveBookingApiId(booking) {
  if (!booking || typeof booking !== 'object') return null;
  const raw = booking.apiId ?? booking.raw?.id ?? null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** @returns {number|null} */
export function parseCheckoutBookingApiId(value) {
  if (value === null || value === undefined || value === '') return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function isChargeToRoomEligibleBooking(booking) {
  if (!booking) return false;
  const status = String(booking.status || '').toLowerCase();
  if (!CHARGE_TO_ROOM_ELIGIBLE_STATUSES.has(status)) return false;
  return resolveBookingApiId(booking) != null;
}

/**
 * @param {Array} bookings
 * @returns {Array}
 */
export function listChargeToRoomEligibleBookings(bookings) {
  return (bookings || []).filter(isChargeToRoomEligibleBooking);
}

/**
 * Choose the booking to charge for room service / charge-to-room checkout.
 *
 * @returns {{ booking: object|null, apiId: number|null }}
 */
export function pickChargeToRoomBooking({
  bookings = [],
  activeStayBooking = null,
  checkoutBookingId = null,
} = {}) {
  const eligible = listChargeToRoomEligibleBookings(bookings);
  const preferredId = parseCheckoutBookingApiId(checkoutBookingId);

  if (isChargeToRoomEligibleBooking(activeStayBooking)) {
    return {
      booking: activeStayBooking,
      apiId: resolveBookingApiId(activeStayBooking),
    };
  }

  if (preferredId) {
    const matched = eligible.find((row) => resolveBookingApiId(row) === preferredId);
    if (matched) {
      return { booking: matched, apiId: preferredId };
    }
  }

  const first = eligible[0] ?? null;
  return {
    booking: first,
    apiId: first ? resolveBookingApiId(first) : null,
  };
}