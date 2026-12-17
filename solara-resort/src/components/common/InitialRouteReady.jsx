import { useLayoutEffect } from 'react';
import { markRouteContentReady } from '../../app/bootstrapSplashLifecycle.js';

const UNIFIED_LOADER_SELECTOR = '[data-unified-route-loader]';

/**
 * After the lazy route mounts, dismiss the HTML splash only when the route is not
 * showing a unified full-page loader (those call markUnifiedLoaderPainted themselves).
 */
export function InitialRouteReady() {
  useLayoutEffect(() => {
    let cancelled = false;
    const frameId = requestAnimationFrame(() => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.querySelector(UNIFIED_LOADER_SELECTOR)) {
        return;
      }
      markRouteContentReady();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
    };
  }, []);

  return null;
}

export default InitialRouteReady;