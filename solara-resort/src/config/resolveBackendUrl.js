const trimTrailingSlash = (url) => String(url || '').replace(/\/+$/, '');

const viteEnv =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : null;

export function isLoopbackHost(hostname) {
  if (!hostname) return true;
  const h = String(hostname).toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

/** RFC 1918 private IPv4 ranges used for LAN dev / mobile testing. */
export function isRfc1918Host(hostname) {
  if (!hostname) return false;
  const h = String(hostname).toLowerCase();
  if (/^192\.168\.(\d{1,3})\.(\d{1,3})$/.test(h)) return true;
  if (/^10\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.(\d{1,3})\.(\d{1,3})$/.test(h)) return true;
  return false;
}

/** Production API hosts must never be rewritten for LAN debugging. */
export function isPublicProductionApiHost(hostname) {
  if (!hostname) return false;
  const h = String(hostname).toLowerCase();
  if (h === 'solarawellnessresort.com' || h.endsWith('.solarawellnessresort.com')) {
    return true;
  }
  if (h === 'vercel.app' || h.endsWith('.vercel.app')) {
    return true;
  }
  return false;
}

function effectivePort(parsed) {
  if (parsed.port) return parsed.port;
  return parsed.protocol === 'https:' ? '443' : '80';
}

function shouldRewriteApiHostname(parsed, browserHostname) {
  const apiHost = parsed.hostname;
  if (!apiHost || !browserHostname || apiHost === browserHostname) {
    return false;
  }
  if (isPublicProductionApiHost(apiHost)) {
    return false;
  }
  if (isLoopbackHost(apiHost)) {
    return true;
  }
  if (isRfc1918Host(apiHost) && effectivePort(parsed) === '8000') {
    return true;
  }
  return false;
}

/**
 * When the guest site is opened via LAN IP or a local hostname, point API calls at the same
 * host while keeping port and path from the configured URL (e.g. :8000/api).
 */
function adaptLoopbackApiUrlToBrowserHost(apiBaseUrl, browserHostname) {
  if (!apiBaseUrl || !browserHostname || isLoopbackHost(browserHostname)) {
    return null;
  }
  try {
    const normalized = String(apiBaseUrl).includes('://') ? String(apiBaseUrl) : `http://${apiBaseUrl}`;
    const parsed = new URL(normalized);
    if (!shouldRewriteApiHostname(parsed, browserHostname)) {
      return null;
    }
    parsed.hostname = browserHostname;
    return trimTrailingSlash(parsed.toString());
  } catch {
    return null;
  }
}

function resolveProductionApiBase(envApiUrl) {
  const fromEnv =
    (typeof envApiUrl === 'string' && envApiUrl.trim()) ||
    (typeof viteEnv?.VITE_API_URL === 'string' && viteEnv.VITE_API_URL.trim()) ||
    '';

  if (fromEnv) {
    return trimTrailingSlash(fromEnv);
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return trimTrailingSlash(`${window.location.origin}/api`);
  }

  return '/api';
}

function resolveProductionStorageBase(envImageUrl) {
  const fromEnv =
    (typeof envImageUrl === 'string' && envImageUrl.trim()) ||
    (typeof viteEnv?.VITE_IMAGE_URL === 'string' && viteEnv.VITE_IMAGE_URL.trim()) ||
    '';

  if (fromEnv) {
    return trimTrailingSlash(fromEnv);
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return trimTrailingSlash(`${window.location.origin}/storage`);
  }

  return '/storage';
}

function applyBrowserHostLanAdaptation(baseUrl, browserHostname) {
  return adaptLoopbackApiUrlToBrowserHost(baseUrl, browserHostname) ?? baseUrl;
}

/**
 * When the site is opened via LAN IP (e.g. http://192.168.0.248:3000), use the same
 * host for the Laravel API unless .env already points at a non-loopback API URL.
 * LAN HTTP inference applies in dev, vite preview, and local staging — not when env
 * already targets a public API host.
 */
export function resolveApiBaseUrl(envApiUrl, fallback = 'http://localhost:8000/api') {
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : '';

  let base;
  if (viteEnv && !viteEnv.DEV) {
    base = resolveProductionApiBase(envApiUrl);
  } else {
    base = trimTrailingSlash(envApiUrl ?? fallback);
  }

  return applyBrowserHostLanAdaptation(base, currentHost);
}

export function resolveStorageBaseUrl(envImageUrl, fallback = 'http://localhost:8000/storage') {
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : '';

  let base;
  if (viteEnv && !viteEnv.DEV) {
    base = resolveProductionStorageBase(envImageUrl);
  } else {
    base = trimTrailingSlash(envImageUrl ?? fallback);
  }

  return applyBrowserHostLanAdaptation(base, currentHost);
}

/** @internal Exposed for unit tests. */
export function adaptApiBaseUrlForBrowserHost(apiBaseUrl, browserHostname) {
  return adaptLoopbackApiUrlToBrowserHost(apiBaseUrl, browserHostname);
}