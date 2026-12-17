import React from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { UnifiedPageLoader } from './UnifiedPageLoader.jsx';

/** Lazy-route fallback — same frame as critical page data gates. */
export function RoutePageFallback({ message }) {
  const { t } = useApp();

  return (
    <UnifiedPageLoader
      message={message ?? t('common.loadingRoute', 'Opening your next sanctuary view…')}
    />
  );
}

export default RoutePageFallback;