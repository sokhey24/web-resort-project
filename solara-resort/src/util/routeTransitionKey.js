/**
 * One-shot params added by a Stripe 3D Secure return. Pages strip them after handling the
 * return; that cleanup must not remount the page (it would drop the open payment modal).
 */
const PAYMENT_RETURN_PARAMS = ['payment_intent', 'payment_intent_client_secret', 'redirect_status', 'food_order'];

/**
 * AnimatePresence key for PageTransition. Account tab URLs share one key so
 * /account ↔ /account/bookings does not remount the portal shell.
 */
export function routeTransitionKey(pathname, search = '') {
  if (pathname === '/account' || pathname.startsWith('/account/')) {
    return '/account';
  }
  if (!search) return pathname;

  const params = new URLSearchParams(search);
  PAYMENT_RETURN_PARAMS.forEach((key) => params.delete(key));
  const rest = params.toString();
  return rest ? `${pathname}?${rest}` : pathname;
}
