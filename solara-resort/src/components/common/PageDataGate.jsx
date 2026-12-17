import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { useSmoothLoadingGate } from '../../hooks/useSmoothLoadingGate.js';
import { PAGE_CONTAINER_CLASS, PAGE_ROUTE_SHELL_CLASS } from '../../util/layoutMetrics.js';
import { ErrorState } from '../ui/ErrorState.jsx';
import { UnifiedPageLoader } from './UnifiedPageLoader.jsx';

let lastRevealedPathname = null;

/** Called by MainLayout on navigation: a different pathname gets a fresh first-load gate. */
export function forgetRevealedPageUnless(pathname) {
  if (lastRevealedPathname !== pathname) lastRevealedPathname = null;
}

/**
 * Holds a page behind the unified full-page loader until its essential first-load data is ready,
 * or shows an error with Retry.
 *
 * Once the page has been revealed it stays mounted for the gate's lifetime: later refetches,
 * filter changes and pagination keep using the page's own in-panel loaders, and payment widgets
 * are never unmounted by a background refresh.
 *
 * @param {object} props
 * @param {boolean} props.loading  essential data has not arrived yet (pass first-load flags, e.g. `isPending`)
 * @param {string|null} [props.error]  blocks the first reveal with ErrorState + Retry
 * @param {() => void} [props.onRetry]
 * @param {string} [props.message]  loader caption
 * @param {string} [props.errorTitle]
 */
export function PageDataGate({ loading, error = null, onRetry, message, errorTitle, children }) {
  const { t } = useApp();
  const { pathname } = useLocation();
  const blocking = Boolean(loading);
  // Filter / pagination URLs remount the route (PageTransition keys on search); on a page the guest
  // is already viewing, the page's own in-panel loaders handle that instead of a full-page loader.
  const [revealed, setRevealed] = useState(
    () => (!blocking && !error) || lastRevealedPathname === pathname
  );
  const showLoader = useSmoothLoadingGate(!revealed && blocking, { minMs: 800 });

  useEffect(() => {
    if (revealed) lastRevealedPathname = pathname;
  }, [revealed, pathname]);

  if (revealed) {
    return children;
  }

  if (!blocking && !error && !showLoader) {
    setRevealed(true);
    return children;
  }

  if (showLoader || blocking) {
    return <UnifiedPageLoader message={message} />;
  }

  return (
    <div className={PAGE_ROUTE_SHELL_CLASS}>
      <div className={`${PAGE_CONTAINER_CLASS} w-full py-16`}>
        <ErrorState
          title={errorTitle ?? t('common.loadErrorTitle', 'Unable to load this page')}
          message={error}
          onRetry={onRetry}
          retryText={t('common.tryAgain', 'Try again')}
        />
      </div>
    </div>
  );
}

export default PageDataGate;
