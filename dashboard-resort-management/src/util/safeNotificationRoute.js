const ALLOWED_PREFIXES = [
  "/booking",
  "/pending-booking",
  "/checkin-today",
  "/checkout-today",
  "/payment-room",
  "/payment-restuarand",
  "/invoice",
  "/resort/guest-inbox",
  "/resort/payments",
  "/customer",
  "/room",
  "/dashboard",
  "/restaurant",
  "/notifications",
];

/**
 * Returns a safe in-app path for notification navigation, or null.
 */
export function safeNotificationRoute(urlOrItem) {
  const item = urlOrItem && typeof urlOrItem === "object" ? urlOrItem : { url: urlOrItem };

  let target = null;
  if (item.booking_id) {
    target = `/booking/bookings?bookingId=${item.booking_id}`;
  } else if (item.order_id) {
    target = `/restaurant/order?orderId=${item.order_id}`;
  } else if (item.url && typeof item.url === "string") {
    const url = item.url;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith("//")) {
      target = url.startsWith("/") ? url : `/${url}`;
    }
  }

  if (!target) return null;
  const path = target.split("?")[0];
  const ok = ALLOWED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

  return ok ? target : null;
}
