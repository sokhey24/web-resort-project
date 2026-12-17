import React, { useId, useMemo } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import {
  LOADER_HEADER_OFFSET_STYLE,
  MAIN_CONTENT_PAGE_LOADER_CLASS,
  PAGE_LOADER_FRAME_CLASS,
} from '../../util/layoutMetrics.js';
import { LoadingSpinner } from './LoadingSpinner.jsx';

/** @typedef {'content' | 'page' | 'viewport' | 'route' | 'section'} LoaderVariant */

const VARIANT_PRESETS = {
  /**
   * Legacy in-layout fetch (adds header offset). Prefer `page` for full #main-content shells.
   */
  content: {
    layoutClass:
      'flex w-full flex-col min-h-[50vh] overflow-x-hidden overflow-y-auto py-6 sm:py-8',
    skipHeaderOffset: false,
  },
  /**
   * Critical page gate inside MainLayout (facility/room detail). Navbar stays mounted — no extra
   * header padding; expands with flex parent chain in #main-content.
   */
  page: {
    layoutClass: MAIN_CONTENT_PAGE_LOADER_CLASS,
    skipHeaderOffset: true,
  },
  /**
   * Large main-column gate (payment, booking retrieval) — still inside MainLayout, no header padding.
   */
  /**
   * Alias of `page` — same main-column contract (kept for backward-compatible call sites).
   */
  viewport: {
    layoutClass: MAIN_CONTENT_PAGE_LOADER_CLASS,
    skipHeaderOffset: true,
  },
  /** React Suspense lazy route fallback — same dimensions as `page`. */
  route: {
    layoutClass: MAIN_CONTENT_PAGE_LOADER_CLASS,
    skipHeaderOffset: true,
  },
  /** In-page region e.g. legal CMS body inside an already padded shell. */
  section: {
    layoutClass:
      'flex w-full flex-col min-h-[40vh] overflow-x-hidden px-4 py-8 sm:py-10 justify-center',
    skipHeaderOffset: true,
  },
};

/**
 * Token-aware loading shell for route suspense and data fetches (light/dark safe).
 *
 * @param {LoaderVariant} [variant='content'] — preset layout; `minHeight` merges extra classes;
 *   `skipHeaderOffset` overrides preset when set.
 */
export function LuxuryDataLoader({
  message,
  variant = 'content',
  minHeight,
  skipHeaderOffset,
  className = '',
}) {
  const { t, language } = useApp();
  const messageId = useId();
  const preset = VARIANT_PRESETS[variant] ?? VARIANT_PRESETS.content;
  const resolvedSkipHeaderOffset =
    skipHeaderOffset !== undefined ? skipHeaderOffset : preset.skipHeaderOffset;

  const layoutClasses = [preset.layoutClass, minHeight, className].filter(Boolean).join(' ');

  const label =
    message && String(message).trim()
      ? String(message).trim()
      : t('common.loading', 'Loading sanctuary details...');

  const screenReaderAnnouncement = useMemo(() => {
    const template = t('common.loadingAnnouncement', 'Loading: {{message}}');
    return template.includes('{{message}}')
      ? template.replace('{{message}}', label)
      : `${template} ${label}`;
  }, [label, t]);

  return (
    <div
      className={`items-center justify-center gap-5 bg-bg text-text ${layoutClasses}`.trim()}
      style={resolvedSkipHeaderOffset ? undefined : LOADER_HEADER_OFFSET_STYLE}
      lang={language === 'km' ? 'km' : 'en'}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-labelledby={messageId}
    >
      <p className="sr-only">{screenReaderAnnouncement}</p>
      <div className={PAGE_LOADER_FRAME_CLASS}>
        <LoadingSpinner />
        <p
          id={messageId}
          className="text-muted text-sm font-medium tracking-wide text-center font-sans text-pretty max-w-md"
        >
          {label}
        </p>
      </div>
    </div>
  );
}

export default LuxuryDataLoader;