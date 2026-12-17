const SPLASH_ID = 'app-splash';
const HIDE_CLASS = 'app-splash--hide';

/**
 * Remove the static HTML bootstrap splash once React has mounted.
 * Idempotent; safe to call more than once.
 */
export function dismissBootstrapSplash() {
  const splash = document.getElementById(SPLASH_ID);
  if (!splash || splash.dataset.dismissed === 'true') return;

  splash.dataset.dismissed = 'true';
  splash.classList.add(HIDE_CLASS);

  const remove = () => {
    splash.remove();
  };

  splash.addEventListener('transitionend', remove, { once: true });
  window.setTimeout(remove, 400);
}

/** @deprecated Use bootstrapSplashLifecycle.js (shell + initial route coordination). */
export function dismissBootstrapSplashAfterPaint() {
  requestAnimationFrame(() => {
    requestAnimationFrame(dismissBootstrapSplash);
  });
}