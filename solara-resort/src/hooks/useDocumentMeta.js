import { useEffect } from 'react';

const BRAND_SUFFIX = 'Solara Luxury Resort';

export const DEFAULT_DOCUMENT_TITLE = 'Solara Luxury Resort & Spa';
export const DEFAULT_DOCUMENT_DESCRIPTION =
  'Experience world-class luxury, beachfront retreats, fine dining, and seamless reservations at Solara Resort.';

export const DEFAULT_OG_TITLE = DEFAULT_DOCUMENT_TITLE;
export const DEFAULT_OG_DESCRIPTION = DEFAULT_DOCUMENT_DESCRIPTION;
export const DEFAULT_OG_IMAGE =
  'https://solararesort.com/images/placeholders/sanctuary-default.jpg';
const DEFAULT_SITE_ORIGIN = 'https://solararesort.com';
export const DEFAULT_OG_URL = `${DEFAULT_SITE_ORIGIN}/`;
export const DEFAULT_ROBOTS_CONTENT = 'index, follow';

function getSiteOrigin() {
  const fromEnv = import.meta.env.VITE_SITE_URL;
  if (typeof fromEnv === 'string' && fromEnv.trim()) {
    try {
      return new URL(fromEnv.trim()).origin;
    } catch {
      /* fall through */
    }
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return DEFAULT_SITE_ORIGIN;
}

function resolveCanonicalUrl(canonicalPath) {
  const origin = getSiteOrigin();
  if (canonicalPath && typeof canonicalPath === 'string') {
    if (/^https?:\/\//i.test(canonicalPath)) {
      return canonicalPath;
    }
    return `${origin}${canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`}`;
  }
  if (typeof window !== 'undefined') {
    return `${origin}${window.location.pathname}${window.location.search}`;
  }
  return DEFAULT_OG_URL;
}

function resolveOgImage(ogImage) {
  if (ogImage && typeof ogImage === 'string' && ogImage.trim()) {
    const trimmed = ogImage.trim();
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
      if (trimmed.startsWith('/')) {
        return `${getSiteOrigin()}${trimmed}`;
      }
      return trimmed;
    }
  }
  return null;
}

function queryMeta(selector) {
  return document.head.querySelector(selector);
}

function ensureMeta(selector, createAttrs) {
  let el = queryMeta(selector);
  if (!el) {
    el = document.createElement('meta');
    Object.entries(createAttrs).forEach(([key, value]) => el.setAttribute(key, value));
    document.head.appendChild(el);
  }
  return el;
}

function ensureCanonicalLink() {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  return el;
}

function captureHeadSnapshot() {
  return {
    title: document.title,
    description: queryMeta('meta[name="description"]')?.getAttribute('content') ?? DEFAULT_DOCUMENT_DESCRIPTION,
    ogTitle: queryMeta('meta[property="og:title"]')?.getAttribute('content') ?? DEFAULT_OG_TITLE,
    ogDescription:
      queryMeta('meta[property="og:description"]')?.getAttribute('content') ?? DEFAULT_OG_DESCRIPTION,
    ogUrl: queryMeta('meta[property="og:url"]')?.getAttribute('content') ?? DEFAULT_OG_URL,
    ogImage: queryMeta('meta[property="og:image"]')?.getAttribute('content') ?? DEFAULT_OG_IMAGE,
    twitterTitle: queryMeta('meta[name="twitter:title"]')?.getAttribute('content') ?? DEFAULT_OG_TITLE,
    twitterDescription:
      queryMeta('meta[name="twitter:description"]')?.getAttribute('content') ?? DEFAULT_OG_DESCRIPTION,
    twitterImage: queryMeta('meta[name="twitter:image"]')?.getAttribute('content') ?? DEFAULT_OG_IMAGE,
    canonicalHref: document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    hadCanonical: Boolean(document.head.querySelector('link[rel="canonical"]')),
    robotsContent:
      queryMeta('meta[name="robots"]')?.getAttribute('content') ?? DEFAULT_ROBOTS_CONTENT,
    hadRobots: Boolean(queryMeta('meta[name="robots"]')),
  };
}

/**
 * Sets document title, description, Open Graph, canonical URL, and optional share image (SPA).
 * Restores resort defaults on unmount so route changes do not leave stale SEO tags.
 *
 * @param {{ title?: string, description?: string, canonicalPath?: string, ogImage?: string, noindex?: boolean }} options
 */
export function useDocumentMeta({
  title,
  description,
  canonicalPath,
  ogImage,
  noindex = false,
} = {}) {
  useEffect(() => {
    const snapshot = captureHeadSnapshot();
    const brandedTitle = title ? `${title} | ${BRAND_SUFFIX}` : snapshot.title;
    const metaDescription = description?.trim() ? description.trim() : snapshot.description;
    const ogTitle = title ? brandedTitle : snapshot.ogTitle;
    const ogDescription = description?.trim() ? metaDescription : snapshot.ogDescription;
    const canonicalUrl = resolveCanonicalUrl(canonicalPath);
    const resolvedOgImage = resolveOgImage(ogImage);

    document.title = brandedTitle;

    const descriptionMeta = ensureMeta('meta[name="description"]', { name: 'description' });
    if (description?.trim()) {
      descriptionMeta.setAttribute('content', metaDescription);
    }

    const ogTitleMeta = ensureMeta('meta[property="og:title"]', { property: 'og:title' });
    ogTitleMeta.setAttribute('content', ogTitle);

    const ogDescriptionMeta = ensureMeta('meta[property="og:description"]', {
      property: 'og:description',
    });
    ogDescriptionMeta.setAttribute('content', ogDescription);

    const ogUrlMeta = ensureMeta('meta[property="og:url"]', { property: 'og:url' });
    ogUrlMeta.setAttribute('content', canonicalUrl);

    const ogImageMeta = ensureMeta('meta[property="og:image"]', { property: 'og:image' });
    const twitterImageMeta = ensureMeta('meta[name="twitter:image"]', { name: 'twitter:image' });
    if (resolvedOgImage) {
      ogImageMeta.setAttribute('content', resolvedOgImage);
      twitterImageMeta.setAttribute('content', resolvedOgImage);
    }

    const canonicalBefore = document.head.querySelector('link[rel="canonical"]');
    const createdCanonical = !canonicalBefore;
    const canonicalLink = ensureCanonicalLink();
    canonicalLink.setAttribute('href', canonicalUrl);

    const twitterTitleMeta = queryMeta('meta[name="twitter:title"]');
    const twitterDescriptionMeta = queryMeta('meta[name="twitter:description"]');
    if (twitterTitleMeta && title) {
      twitterTitleMeta.setAttribute('content', ogTitle);
    }
    if (twitterDescriptionMeta && description?.trim()) {
      twitterDescriptionMeta.setAttribute('content', ogDescription);
    }

    let robotsMeta = queryMeta('meta[name="robots"]');
    const createdRobots = !robotsMeta;
    if (noindex) {
      robotsMeta = ensureMeta('meta[name="robots"]', { name: 'robots' });
      robotsMeta.setAttribute('content', 'noindex, nofollow');
    }

    return () => {
      document.title = DEFAULT_DOCUMENT_TITLE;

      descriptionMeta.setAttribute('content', DEFAULT_DOCUMENT_DESCRIPTION);
      ogTitleMeta.setAttribute('content', DEFAULT_OG_TITLE);
      ogDescriptionMeta.setAttribute('content', DEFAULT_OG_DESCRIPTION);
      ogUrlMeta.setAttribute('content', DEFAULT_OG_URL);
      ogImageMeta.setAttribute('content', snapshot.ogImage);
      twitterImageMeta.setAttribute('content', snapshot.twitterImage);

      if (twitterTitleMeta) {
        twitterTitleMeta.setAttribute('content', DEFAULT_OG_TITLE);
      }
      if (twitterDescriptionMeta) {
        twitterDescriptionMeta.setAttribute('content', DEFAULT_OG_DESCRIPTION);
      }

      if (createdCanonical) {
        canonicalLink.remove();
      } else if (snapshot.hadCanonical && snapshot.canonicalHref) {
        canonicalLink.setAttribute('href', snapshot.canonicalHref);
      } else {
        canonicalLink.remove();
      }

      if (noindex && robotsMeta) {
        robotsMeta.setAttribute(
          'content',
          snapshot.hadRobots
            ? snapshot.robotsContent || DEFAULT_ROBOTS_CONTENT
            : DEFAULT_ROBOTS_CONTENT
        );
      }
    };
  }, [title, description, canonicalPath, ogImage, noindex]);
}