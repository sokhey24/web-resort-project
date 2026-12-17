import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../../context/AppContext.jsx';
import { ROUTES } from '../../../config/routes.js';
import { useDiningCart } from '../../../pages/Dining/useDiningCart.js';

export function useHomeDiningCart() {
  const navigate = useNavigate();
  const { currency, t, addToast } = useApp();
  const {
    items: cartItems,
    addToCart,
    increment,
    decrement,
    removeItem,
    clearCart,
    total: cartTotal,
    totalCount,
  } = useDiningCart();

  const handleDiningAddToCart = useCallback(
    (dish) => {
      const added = addToCart(dish);
      if (added) {
        addToast?.(t('dining.addedToCart', 'Added to your order'), 'success', 1500);
      }
    },
    [addToCart, addToast, t]
  );

  const handleDiningCheckoutConfirm = useCallback(
    ({ paymentMethod } = {}) => {
      clearCart();
      if (paymentMethod === 'khqr') {
        addToast?.(
          t(
            'dining.orderConfirmedKhqr',
            'QR payment noted — complete your table reservation on the dining page.'
          ),
          'success'
        );
      } else {
        addToast?.(
          t('dining.orderConfirmedCash', 'Order confirmed (cash). Pay at the table when served.'),
          'success'
        );
      }
      navigate(`${ROUTES.dining}#table-reservation`);
    },
    [clearCart, addToast, t, navigate]
  );

  return {
    currency,
    t,
    cartItems,
    increment,
    decrement,
    removeItem,
    cartTotal,
    totalCount,
    handleDiningAddToCart,
    handleDiningCheckoutConfirm,
  };
}
