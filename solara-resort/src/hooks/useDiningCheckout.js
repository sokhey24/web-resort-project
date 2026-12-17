import { useCallback, useMemo, useState } from 'react';
import { submitDiningCheckout } from '../util/diningCheckout.js';
import {
  appendDiningOrderHistory,
  DINING_ORDER_PLACED_EVENT,
} from '../util/diningOrderHistory.js';
import { useDiningCart } from '../pages/Dining/DiningCartContext.jsx';
import { useApp } from '../context/AppContext.jsx';
import { DINING_AUTH_GATE } from '../util/customerAuthOptions.js';
import {
  parseCheckoutBookingApiId,
  pickChargeToRoomBooking,
} from '../util/diningChargeToRoom.js';

export function useDiningCheckout({ cartItems, clearCart, addToast, t, user, bookings }) {
  const { ensureCustomerAuthenticated, diningPromo, setDiningPromo } = useApp();
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  const chargeToRoomTarget = useMemo(
    () => pickChargeToRoomBooking({ bookings }),
    [bookings]
  );
  const activeBooking = chargeToRoomTarget.booking;
  const canChargeToRoom = chargeToRoomTarget.apiId != null;

  const handleCheckoutConfirm = useCallback(
    async ({ paymentMethod, fulfillmentType = 'dine_in', bookingId: bookingIdOverride = null } = {}) => {
      if (!user) {
        ensureCustomerAuthenticated(DINING_AUTH_GATE);
        return { ok: false };
      }

      setCheckoutLoading(true);

      let resolvedBookingId = parseCheckoutBookingApiId(bookingIdOverride);
      if (paymentMethod === 'charge_to_room') {
        resolvedBookingId =
          resolvedBookingId ?? chargeToRoomTarget.apiId ?? null;
        if (!resolvedBookingId) {
          setCheckoutLoading(false);
          const msg = t(
            'dining.chargeToRoomNoStay',
            'Charge to room requires a confirmed or in-house stay on your account.'
          );
          addToast?.(msg, 'error');
          return { ok: false, error: msg };
        }
      } else if (fulfillmentType === 'room_delivery' && resolvedBookingId == null) {
        resolvedBookingId = chargeToRoomTarget.apiId;
      }

      const result = await submitDiningCheckout({
        cartItems,
        paymentMethod,
        fulfillmentType,
        couponCode: diningPromo?.code,
        bookingId: resolvedBookingId,
      });
      setCheckoutLoading(false);

      if (!result.ok) {
        addToast?.(
          typeof result.error === 'string'
            ? result.error
            : t('dining.checkoutFailed', 'Unable to place your order. Please try again.'),
          'error'
        );
        return result;
      }

      const code = result.order?.order_code ?? result.order?.id;
      const userId = user?.raw?.id ?? user?.id ?? null;

      appendDiningOrderHistory(result.order, cartItems, userId);
      window.dispatchEvent(
        new CustomEvent(DINING_ORDER_PLACED_EVENT, { detail: { order: result.order } })
      );

      if (paymentMethod === 'khqr' && result.khqr) {
        addToast?.(
          t('dining.orderCreatedKhqr', 'Order {{code}} created — complete Bakong payment below.', {
            code,
          }).replace('{{code}}', code ?? ''),
          'success'
        );
        return result;
      }

      if (paymentMethod === 'card') {
        addToast?.(
          t('dining.orderCreatedCard', 'Order {{code}} created — enter your card details below.').replace(
            '{{code}}',
            code ?? ''
          ),
          'success'
        );
        return result;
      }

      clearCart?.();
      setDiningPromo?.(null);
      addToast?.(
        t('dining.orderCreated', 'Order {{code}} sent to the kitchen.', { code }).replace(
          '{{code}}',
          code ?? ''
        ),
        'success'
      );
      return result;
    },
    [
      cartItems,
      clearCart,
      addToast,
      t,
      user,
      chargeToRoomTarget.apiId,
      ensureCustomerAuthenticated,
      diningPromo?.code,
      setDiningPromo,
    ]
  );

  return {
    checkoutLoading,
    handleCheckoutConfirm,
    activeBooking,
    canChargeToRoom,
    chargeToRoomApiId: chargeToRoomTarget.apiId,
  };
}
