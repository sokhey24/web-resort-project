import React, { useLayoutEffect } from 'react';
import { LuxuryDataLoader } from './LuxuryDataLoader.jsx';
import { markUnifiedLoaderPainted } from '../../app/bootstrapSplashLifecycle.js';
import { PAGE_ROUTE_SHELL_CLASS } from '../../util/layoutMetrics.js';

/**
 * Single full-page loading contract for bootstrap handoff, Suspense fallback,
 * critical data gates, and protected-route verification.
 */
export function UnifiedPageLoader({ message, className = 'flex-1' }) {
  useLayoutEffect(() => {
    markUnifiedLoaderPainted();
  }, []);

  return (
    <div className={PAGE_ROUTE_SHELL_CLASS} data-unified-route-loader="">
      <LuxuryDataLoader variant="page" message={message} className={className} />
    </div>
  );
}

export default UnifiedPageLoader;