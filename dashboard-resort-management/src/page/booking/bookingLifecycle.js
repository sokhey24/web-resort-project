import { fmtAmt } from "../Payment/paymentHelpers";

/** Matches API balance tolerance (BookingService / syncBalance). */
export const BALANCE_EPSILON = 0.009;

export const CHECKOUT_TODAY_PATH = "/booking/checkout";

/** Legacy / spec alias — desk lives at CHECKOUT_TODAY_PATH. */
export const CHECKOUT_TODAY_ALIAS_PATH = "/resort/checkout-today";

export function bookingOutstandingBalance(booking) {
  return Number(booking?.balance_due ?? 0);
}

export function hasOutstandingBalance(booking) {
  return bookingOutstandingBalance(booking) > BALANCE_EPSILON;
}

export function checkoutTodaySearchUrl(booking) {
  const code = booking?.booking_code ?? "";
  if (!code) return CHECKOUT_TODAY_PATH;
  const params = new URLSearchParams({ search: code });
  return `${CHECKOUT_TODAY_PATH}?${params.toString()}`;
}

export function checkoutBlockedMessage(booking) {
  const due = bookingOutstandingBalance(booking);
  return `Cannot complete stay. Outstanding balance of ${fmtAmt(due)} must be collected first.`;
}