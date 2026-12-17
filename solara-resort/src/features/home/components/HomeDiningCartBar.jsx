import React from 'react';
import { CardlistSummaryOrder } from '../../../pages/Dining/CardlistSummaryOrder.jsx';
import { useHomeDiningCartContext } from '../context/HomeDiningCartContext.jsx';

export function HomeDiningCartBar() {
  const {
    currency,
    t,
    cartItems,
    increment,
    decrement,
    removeItem,
    handleDiningCheckoutConfirm,
    cartTotal,
    totalCount,
  } = useHomeDiningCartContext();

  return (
    <CardlistSummaryOrder
      items={cartItems}
      currency={currency}
      t={t}
      onIncrement={increment}
      onDecrement={decrement}
      onRemove={removeItem}
      onCheckoutConfirm={handleDiningCheckoutConfirm}
      total={cartTotal}
      totalCount={totalCount}
    />
  );
}
