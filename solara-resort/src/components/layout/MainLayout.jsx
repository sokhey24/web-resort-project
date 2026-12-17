import React, { Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { RouteErrorBoundary } from '../common/RouteErrorBoundary.jsx';
import { RoutePageFallback } from '../common/RoutePageFallback.jsx';
import { Navbar } from './Navbar.jsx';
import { Footer } from './Footer.jsx';
import { ToastContainer } from '../toast/ToastContainer.jsx';
import { GeminiAssistantWidget } from '../ai/GeminiAssistantWidget.jsx';
import { PageTransition } from '../motion/PageTransition.jsx';
import { DiningCartProvider } from '../../pages/Dining/DiningCartContext.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { CustomerAuthGateModal } from '../auth/CustomerAuthGateModal.jsx';
import { InitialRouteReady } from '../common/InitialRouteReady.jsx';
import { LuxuryDataLoader } from '../common/LuxuryDataLoader.jsx';
import { forgetRevealedPageUnless } from '../common/PageDataGate.jsx';
import { ErrorState } from '../ui/ErrorState.jsx';
import { Button } from '../ui/Button.jsx';
import { markAppShellReady, markInitialRouteFailed } from '../../app/bootstrapSplashLifecycle.js';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';

/** Matches the splash safety cap: after this the guest may continue with default content. */
const SHELL_SLOW_MS = 15_000;

function ShellFrame({ children }) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-bg text-text px-4">
      {children}
    </div>
  );
}

export const MainLayout = () => {
  const { authGate, authStatus, closeCustomerAuthGate, t } = useApp();
  const cms = useWebsiteContent();
  const location = useLocation();
  const routeErrorResetKey = `${location.pathname}${location.search}`;

  // Latched: once the shell has rendered it never returns to the loader, so a later session
  // re-check or CMS refetch cannot unmount the page (e.g. an in-progress Stripe or KHQR payment).
  const [shellReady, setShellReady] = useState(false);
  const [slow, setSlow] = useState(false);

  const authSettled = authStatus !== 'loading';
  const cmsHasData = Object.keys(cms.grouped).length > 0;
  const cmsSettled = !cms.loading && (!cms.error || cmsHasData);
  const ready = shellReady || (authSettled && cmsSettled);
  if (ready && !shellReady) {
    setShellReady(true);
  }

  const showShellError = !ready && authSettled && !cms.loading && Boolean(cms.error);

  useLayoutEffect(() => {
    if (ready) markAppShellReady();
  }, [ready]);

  // The splash must not hide the error screen.
  useLayoutEffect(() => {
    if (!showShellError) return;
    markAppShellReady();
    markInitialRouteFailed();
  }, [showShellError]);

  useEffect(() => {
    forgetRevealedPageUnless(location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    if (ready) return undefined;
    const timer = window.setTimeout(() => setSlow(true), SHELL_SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);

  const continueWithDefaults = () => setShellReady(true);

  if (!ready) {
    if (showShellError) {
      return (
        <ShellFrame>
          <div className="w-full max-w-lg">
            <ErrorState
              title={t('common.shellErrorTitle', 'We could not load the resort website')}
              message={cms.error}
              onRetry={cms.fetching ? undefined : cms.reload}
              retryText={t('common.tryAgain', 'Try again')}
            />
            <div className="text-center -mt-2">
              <button
                type="button"
                onClick={continueWithDefaults}
                className="text-xs text-gold underline cursor-pointer"
              >
                {t('common.shellContinue', 'Continue anyway')}
              </button>
            </div>
          </div>
        </ShellFrame>
      );
    }

    return (
      <ShellFrame>
        <LuxuryDataLoader
          variant="section"
          message={t('common.shellLoading', 'Preparing your sanctuary…')}
        />
        {slow && (
          <div className="flex flex-col items-center gap-3 pb-10 text-center">
            <p className="text-xs text-muted max-w-sm">
              {t('common.shellSlow', 'This is taking longer than usual.')}
            </p>
            <Button variant="outline" size="sm" onClick={continueWithDefaults}>
              {t('common.shellContinue', 'Continue anyway')}
            </Button>
          </div>
        )}
      </ShellFrame>
    );
  }

  return (
    <DiningCartProvider>
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-bg text-text selection:bg-gold/20 selection:text-gold-light">
      <Navbar />
      <main id="main-content" className="flex flex-col flex-1 w-full min-h-0 min-w-0 overflow-x-hidden">
        {/* Suspense inside PageTransition so lazy chunk fallback keeps the same route shell. */}
        <PageTransition>
          <Suspense fallback={<RoutePageFallback />}>
            <RouteErrorBoundary resetKey={routeErrorResetKey}>
              <Outlet />
              <InitialRouteReady />
            </RouteErrorBoundary>
          </Suspense>
        </PageTransition>
      </main>
      <Footer />
      <ToastContainer />
      <GeminiAssistantWidget />
      <CustomerAuthGateModal
        isOpen={authGate.open}
        onClose={closeCustomerAuthGate}
        t={t}
        returnPath={authGate.returnPath}
        titleKey={authGate.titleKey}
        descKey={authGate.descKey}
      />
    </div>
    </DiningCartProvider>
  );
};
