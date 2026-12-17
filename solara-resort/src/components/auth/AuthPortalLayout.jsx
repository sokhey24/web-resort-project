import React from 'react';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import { getCmsMediaUrl } from '../../util/marketingContent.js';
import { SITE_PAGE_TOP_STYLE } from '../../util/layoutMetrics.js';

/**
 * CMS cover scoped to main content (above footer); centers the portal card in the flex main column.
 */
export function AuthPortalLayout({ children }) {
  const { grouped } = useWebsiteContent();
  const coverUrl = getCmsMediaUrl(grouped, 'auth', 'cover_image');

  return (
    <div className="relative flex flex-1 flex-col w-full min-h-0">
      {coverUrl ? (
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden" aria-hidden>
          <img src={coverUrl} alt="" className="w-full h-full object-cover" decoding="async" />
          <div className="absolute inset-0 bg-bg/60 dark:bg-bg/70 backdrop-blur-[1px]" />
        </div>
      ) : null}
      <div
        className={`relative z-[1] flex flex-1 flex-col items-center justify-center w-full min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 ${
          coverUrl ? '' : 'bg-bg'
        }`}
        style={SITE_PAGE_TOP_STYLE}
      >
        {children}
      </div>
    </div>
  );
}