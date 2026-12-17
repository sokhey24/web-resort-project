import { createGuestFoodOrder } from '../services/api/diningApi.js';
import { getAccessToken } from '../store/authStore.js';
import { getApiErrorMessage, localizeApiMessage, tCurrent } from '../services/api/errors.js';
import { parseCheckoutBookingApiId } from './diningChargeToRoom.js';

const REQUEST_ID_KEY = 'solara-food-order-request-id';

export function getOrCreateFoodOrderRequestId() {
  try {
    const existing = sessionStorage.getItem(REQUEST_ID_KEY);
    if (existing) return existing;
    const id = `fo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(REQUEST_ID_KEY, id);
    return id;
  } catch {
    return `fo-${Date.now()}`;
  }
}

export function clearFoodOrderRequestId() {
  try {
    sessionStorage.removeItem(REQUEST_ID_KEY);
  } catch {
    // ignore
  }
}

/**
 * @param {object} options
 * @param {Array} options.cartItems
 * @param {'cash'|'khqr'|'card'|'charge_to_room'} options.paymentMethod
 * @param {'dine_in'|'room_delivery'} options.fulfillmentType
 * @param {number|null} options.bookingId
 */
export async function submitDiningCheckout({
  cartItems,
  paymentMethod,
  fulfillmentType = 'dine_in',
  bookingId = null,
  couponCode = null,
}) {
  if (!getAccessToken()) {
    return { ok: false, error: 'sign_in_required' };
  }

  const items = (cartItems || [])
    .map((line) => ({
      menu_item_id: Number(line.menuItemId ?? line.id),
      quantity: Number(line.quantity) || 1,
    }))
    .filter((row) => row.menu_item_id > 0 && row.quantity > 0);

  if (items.length === 0) {
    return { ok: false, error: 'empty_cart' };
  }

  const bookingApiId = parseCheckoutBookingApiId(bookingId);

  if (paymentMethod === 'charge_to_room' && !bookingApiId) {
    return {
      ok: false,
      error: tCurrent(
        'dining.chargeToRoomNoStay',
        'Charge to room requires a confirmed or in-house stay on your account.'
      ),
    };
  }

  const resolvedFulfillment =
    paymentMethod === 'charge_to_room' ? 'room_delivery' : fulfillmentType || 'dine_in';

  const payload = {
    client_request_id: getOrCreateFoodOrderRequestId(),
    fulfillment_type: resolvedFulfillment,
    payment_method: paymentMethod,
    items,
  };

  if (bookingApiId && (paymentMethod === 'charge_to_room' || resolvedFulfillment === 'room_delivery')) {
    payload.booking_id = bookingApiId;
  }

  if (couponCode) {
    payload.coupon_code = String(couponCode).trim();
  }

  try {
    const data = await createGuestFoodOrder(payload);
    clearFoodOrderRequestId();
    return {
      ok: true,
      order: data?.data ?? data,
      khqr: data?.khqr ?? null,
    };
  } catch (error) {
    return {
      ok: false,
      error: mapDiningCheckoutError(error),
      fieldErrors: collectDiningCheckoutFieldErrors(error),
    };
  }
}

/** All 422 messages as `{ field, message }` rows, in display order (known fields first). */
export function collectDiningCheckoutFieldErrors(error, t) {
  const translate = typeof t === 'function' ? t : (path, fb) => tCurrent(path, fb);
  const errors = error?.response?.status === 422 ? error.response.data?.errors : null;
  if (!errors || typeof errors !== 'object') return [];

  const known = DINING_ERROR_FIELD_ORDER.filter((field) => field in errors);
  const rest = Object.keys(errors).filter((field) => !known.includes(field));
  const rows = [];
  for (const field of [...known, ...rest]) {
    const list = Array.isArray(errors[field]) ? errors[field] : [errors[field]];
    for (const message of list) {
      if (typeof message === 'string' && message.trim()) {
        rows.push({ field, message: localizeApiMessage(message, translate) });
      }
    }
  }
  return rows;
}

const DINING_ERROR_FIELD_ORDER = [
  'booking_id',
  'payment_method',
  'fulfillment_type',
  'items',
  'coupon_code',
];

export function mapDiningCheckoutError(error, t) {
  const translate = typeof t === 'function' ? t : (path, fb) => tCurrent(path, fb);
  const errors = error?.response?.data?.errors;
  if (errors && typeof errors === 'object') {
    for (const field of DINING_ERROR_FIELD_ORDER) {
      const raw = errors[field];
      const message = Array.isArray(raw) ? raw[0] : raw;
      if (typeof message === 'string' && message.trim()) {
        return localizeApiMessage(message, translate);
      }
    }
  }

  return getApiErrorMessage(
    error,
    translate,
    translate('dining.checkoutFailed', 'Unable to place your order. Please try again.')
  );
}
