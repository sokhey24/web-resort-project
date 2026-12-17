/** Shared top clearance below the fixed Navbar (--site-header-height from index.css + ResizeObserver). */
export const SITE_PAGE_TOP_STYLE = {
  paddingTop: 'calc(var(--site-header-height, 68px) + 2rem)',
};

/** Standard page root: flex child of #main-content, no horizontal bleed. */
export const PAGE_ROUTE_SHELL_CLASS =
  'w-full min-w-0 flex flex-1 flex-col overflow-x-hidden';

/**
 * Bottom padding for fixed cart / concierge FAB — includes iOS safe area.
 * Pair with `.pb-page-safe` on route roots.
 */
export const PAGE_BOTTOM_SAFE_CLASS =
  'pb-[max(6rem,calc(1.5rem+env(safe-area-inset-bottom,0px)))]';

/** Default content column (matches Navbar/Footer). */
export const PAGE_CONTAINER_CLASS = 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-w-0';

/**
 * Loader body inside #main-content — matches PAGE_CONTAINER horizontal padding / max width.
 */
export const PAGE_LOADER_FRAME_CLASS = [
  'flex flex-1 flex-col items-center justify-center gap-5 w-full min-w-0 py-4',
  PAGE_CONTAINER_CLASS,
].join(' ');

/** Responsive marketing hero min-heights. */
export const HERO_HEIGHT_MARKETING_CLASS =
  'min-h-[clamp(20rem,50dvh,28rem)] sm:min-h-[460px] lg:min-h-[580px]';

export const HERO_HEIGHT_HOME_CLASS =
  'min-h-[clamp(22rem,55dvh,30rem)] sm:min-h-[480px] lg:min-h-[640px]';

/** Content-area loaders below the fixed Navbar (matches LuxuryDataLoader `content` variant). */
export const LOADER_HEADER_OFFSET_STYLE = {
  paddingTop: 'calc(var(--site-header-height, 68px) + 1.5rem)',
};

/**
 * Reserve space for Footer + safe area so page gates do not jump when real content mounts.
 * Uses dvh for mobile browsers; clamp keeps small viewports from overflowing.
 */
export const MAIN_CONTENT_PAGE_MIN_HEIGHT_CLASS =
  'min-h-[calc(100dvh-var(--site-header-height,68px)-clamp(5rem,16vh,11rem))]';

/**
 * Tailwind layout for page-level loaders inside MainLayout (#main-content → PageTransition).
 * Fills remaining main column height without duplicating navbar offset padding.
 */
export const MAIN_CONTENT_PAGE_LOADER_CLASS = [
  'flex flex-1 flex-col min-h-0 w-full overflow-x-hidden overflow-y-auto',
  MAIN_CONTENT_PAGE_MIN_HEIGHT_CLASS,
].join(' ');

/** Main column loader with generous vertical footprint (payment, auth-heavy flows). */
export const VIEWPORT_MAIN_LOADER_CLASS = [
  'flex flex-1 flex-col min-h-0 w-full overflow-x-hidden overflow-y-auto',
  'min-h-[calc(100dvh-var(--site-header-height,68px)-clamp(4rem,12vh,9rem))]',
].join(' ');