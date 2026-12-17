import { dismissBootstrapSplash } from './dismissBootstrapSplash.js';

/** Hard cap so a failed chunk or shell never traps the user on the splash. */
const SPLASH_MAX_WAIT_MS = 15_000;

/**
 * Bootstrap phases (documentation only — no external state library):
 * APP_BOOTING → SHELL_READY → (ROUTE_LOADING | CRITICAL_DATA_LOADING) → ROUTE_READY
 * ROUTE_ERROR releases splash so error UI is visible.
 */

let reactRootMounted = false;
let appShellReady = false;
/** Splash hides after unified in-app loader paints or route content is shown without a loader. */
let bootstrapHandoffReady = false;
let dismissScheduled = false;
let safetyTimerId = null;

function scheduleSplashDismiss() {
  if (dismissScheduled) return;
  if (!reactRootMounted || !appShellReady || !bootstrapHandoffReady) return;

  dismissScheduled = true;
  if (safetyTimerId != null) {
    window.clearTimeout(safetyTimerId);
    safetyTimerId = null;
  }

  const run = () => dismissBootstrapSplash();
  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    run();
    return;
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(run);
  });
}

export function markReactRootMounted() {
  reactRootMounted = true;
  scheduleSplashDismiss();
}

export function markAppShellReady() {
  appShellReady = true;
  scheduleSplashDismiss();
}

/** Unified route/page loader is visible — hand off from HTML splash to in-app frame. */
export function markUnifiedLoaderPainted() {
  bootstrapHandoffReady = true;
  scheduleSplashDismiss();
}

/** Route rendered meaningful content without a unified full-page loader. */
export function markRouteContentReady() {
  bootstrapHandoffReady = true;
  scheduleSplashDismiss();
}

/** @deprecated Prefer markRouteContentReady — kept for existing call sites. */
export function markInitialRouteReady() {
  markRouteContentReady();
}

/** Route chunk/render failed during bootstrap — release splash so error UI is visible. */
export function markInitialRouteFailed() {
  bootstrapHandoffReady = true;
  scheduleSplashDismiss();
}

export function startBootstrapSplashSafetyTimer() {
  if (typeof window === 'undefined' || safetyTimerId != null) return;
  safetyTimerId = window.setTimeout(() => {
    bootstrapHandoffReady = true;
    scheduleSplashDismiss();
    dismissBootstrapSplash();
  }, SPLASH_MAX_WAIT_MS);
}