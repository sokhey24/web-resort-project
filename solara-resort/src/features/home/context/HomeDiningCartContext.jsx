import React, { createContext, useContext } from 'react';
import { useHomeDiningCart } from '../hooks/useHomeDiningCart.js';

const HomeDiningCartContext = createContext(null);

export function HomeDiningCartProvider({ children }) {
  const value = useHomeDiningCart();
  return (
    <HomeDiningCartContext.Provider value={value}>{children}</HomeDiningCartContext.Provider>
  );
}

export function useHomeDiningCartContext() {
  const ctx = useContext(HomeDiningCartContext);
  if (!ctx) {
    throw new Error('useHomeDiningCartContext must be used within HomeDiningCartProvider');
  }
  return ctx;
}
