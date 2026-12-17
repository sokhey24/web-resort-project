import React, { createContext, useContext } from 'react';
import { useHomeCmsValue } from '../hooks/useHomeCmsValue.js';

const HomeCmsContext = createContext(null);

export function HomeCmsProvider({ children }) {
  const value = useHomeCmsValue();
  return <HomeCmsContext.Provider value={value}>{children}</HomeCmsContext.Provider>;
}

export function useHomeCms() {
  const ctx = useContext(HomeCmsContext);
  if (!ctx) {
    throw new Error('useHomeCms must be used within HomeCmsProvider');
  }
  return ctx;
}
