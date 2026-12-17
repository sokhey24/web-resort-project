const GUEST_DEV_PORT = 3000;
const LOCAL_FALLBACK = `http://localhost:${GUEST_DEV_PORT}`;

function isPrivateLanHost(hostname) {
  return (
    /^192\.168\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
  );
}

function isLoopbackHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function guestOriginForDevBrowser(protocol, hostname) {
  return `${protocol}//${hostname}:${GUEST_DEV_PORT}`;
}

/** Guest website origin for CMS preview links (env → same LAN host :3000 → production host). */
export function resolveGuestSiteUrl() {
  if (typeof window === "undefined") {
    const fromEnv = String(import.meta.env.VITE_GUEST_SITE_URL || "").trim();
    return fromEnv ? fromEnv.replace(/\/+$/, "") : LOCAL_FALLBACK;
  }

  const { protocol, hostname } = window.location;
  const fromEnv = String(import.meta.env.VITE_GUEST_SITE_URL || "").trim();

  if (fromEnv) {
    try {
      const normalized = fromEnv.includes("://") ? fromEnv : `http://${fromEnv}`;
      const parsed = new URL(normalized);
      if (!isLoopbackHost(parsed.hostname)) {
        return fromEnv.replace(/\/+$/, "");
      }
      // Loopback in .env: follow the dashboard tab host (LAN phone/PC → guest :3000 on same IP).
      return guestOriginForDevBrowser(protocol, hostname);
    } catch {
      return fromEnv.replace(/\/+$/, "");
    }
  }

  if (isLoopbackHost(hostname) || isPrivateLanHost(hostname)) {
    return guestOriginForDevBrowser(protocol, hostname);
  }

  const guestHost = hostname.replace(/^admin\./, "").replace(/^dashboard\./, "");
  return `${protocol}//${guestHost}`;
}