import config from './config.js';

/** Strip leading slashes and a redundant `storage/` segment (imageUrl already points at /storage). */
function normalizePublicDiskPath(path) {
  let p = String(path || '').replace(/^\/+/, '');
  if (/^storage\//i.test(p)) {
    p = p.replace(/^storage\//i, '');
  }
  return p;
}

/**
 * Build a browser-loadable URL for Laravel public disk paths or API absolute URLs.
 * Rewrites …/storage/… to VITE_IMAGE_URL (or LAN host via resolveStorageBaseUrl).
 */
/** Activity/CMS image: keep Vite-bundled or absolute URLs; rewrite Laravel storage paths only. */
export function resolveActivityImage(src) {
  if (!src) return null;
  const str = String(src);
  if (/^https?:\/\//i.test(str)) {
    return /\/storage\//i.test(str) ? resolveStorageUrl(str) : str;
  }
  if (str.startsWith('/') && !str.startsWith('/storage')) {
    return str;
  }
  return resolveStorageUrl(src) || src;
}

export function resolveStorageUrl(pathOrUrl) {
  if (!pathOrUrl) return null;
  const str = String(pathOrUrl);
  if (/^https?:\/\//i.test(str)) {
    const storageTail = str.match(/\/storage\/(.+)$/i);
    if (storageTail) {
      const base = config.imageUrl.replace(/\/+$/, '');
      const tail = normalizePublicDiskPath(storageTail[1]);
      return tail ? `${base}/${tail}` : base;
    }
    if (/\.r2\.dev\//i.test(str) || /cloudflarestorage\.com\//i.test(str)) {
      return str;
    }
    return str;
  }
  const path = normalizePublicDiskPath(str);
  if (!path) return config.imageUrl.replace(/\/+$/, '') || null;
  return `${config.imageUrl.replace(/\/+$/, '')}/${path}`;
}

/** Primary room photo from API room payload (catalog + booking relations). */
export function resolveRoomFeaturedImage(room) {
  if (!room) return null;
  const images = room.images || [];
  const primary = images.find((img) => img.is_primary) || images[0];
  return (
    resolveStorageUrl(primary?.url) ||
    resolveStorageUrl(primary?.image_path) ||
    null
  );
}

export function resolveResortFeaturedImage(resort) {
  if (!resort) return null;
  return (
    resolveStorageUrl(resort.cover_image_url) ||
    resolveStorageUrl(resort.cover_image) ||
    null
  );
}

export const ROOM_IMAGE_PLACEHOLDER = '/placeholder-room.jpg';

const RESPONSIVE_WIDTHS = [400, 640, 960, 1200];

function isSvgUrl(url) {
  return /\.svg(\?|$)/i.test(String(url || ''));
}

function isUnsplashUrl(url) {
  try {
    return /(^|\.)images\.unsplash\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

function isCloudflareImagesUrl(url) {
  try {
    return /imagedelivery\.net$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Rewrite Unsplash URLs to a target width (format=auto keeps WebP/AVIF when supported). */
function unsplashWidthUrl(url, width) {
  try {
    const u = new URL(url);
    u.searchParams.set('auto', 'format');
    u.searchParams.set('fit', 'crop');
    u.searchParams.set('q', '80');
    u.searchParams.set('w', String(width));
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * Build srcSet when the CDN supports width variants; otherwise null (single `src` fallback).
 */
export function buildResponsiveSrcSet(rawUrl, defaultWidth = 1200) {
  const resolvedUrl = resolveStorageUrl(rawUrl) || rawUrl;
  if (!resolvedUrl || !/^https?:\/\//i.test(resolvedUrl) || isSvgUrl(resolvedUrl)) {
    return null;
  }

  const widths = RESPONSIVE_WIDTHS.filter((w) => w <= defaultWidth);
  if (!widths.length) {
    widths.push(defaultWidth);
  }

  if (isUnsplashUrl(resolvedUrl)) {
    return widths.map((w) => `${unsplashWidthUrl(resolvedUrl, w)} ${w}w`).join(', ');
  }

  if (isCloudflareImagesUrl(resolvedUrl)) {
    try {
      const u = new URL(resolvedUrl);
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const accountHash = parts[0];
        const imageId = parts[1];
        const base = `${u.protocol}//${u.host}/${accountHash}/${imageId}`;
        return widths
          .map((w) => `${base}/w=${w},q=80,format=auto ${w}w`)
          .join(', ');
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Standard `<img>` props for room photography (lazy load, optional srcSet, stable fallbacks).
 */
export function buildResponsiveImageProps(
  rawUrl,
  { defaultWidth = 1200, sizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 1200px' } = {}
) {
  const resolvedUrl = resolveStorageUrl(rawUrl);
  if (!resolvedUrl) {
    return { src: ROOM_IMAGE_PLACEHOLDER, loading: 'lazy', decoding: 'async' };
  }

  if (isSvgUrl(resolvedUrl) || !resolvedUrl.startsWith('http')) {
    return { src: resolvedUrl, loading: 'lazy', decoding: 'async' };
  }

  const srcSet = buildResponsiveSrcSet(resolvedUrl, defaultWidth);
  const src = isUnsplashUrl(resolvedUrl)
    ? unsplashWidthUrl(resolvedUrl, defaultWidth)
    : resolvedUrl;

  const props = {
    src,
    loading: 'lazy',
    decoding: 'async',
    sizes,
  };

  if (srcSet) {
    props.srcSet = srcSet;
  }

  return props;
}
