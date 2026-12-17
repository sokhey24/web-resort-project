import { ProfileStore } from "../store/ProfileStore";

const PROFILE_STORE_KEY = "ResortProfileStore";

/** Authoritative token: Zustand persist (`ResortProfileStore.state.access_token`). */
export function getTokenFromProfileStore() {
  try {
    const raw = localStorage.getItem(PROFILE_STORE_KEY);
    const store = raw ? JSON.parse(raw) : null;
    return store?.state?.access_token || null;
  } catch {
    return null;
  }
}

export const getToken = () => getTokenFromProfileStore();

export const getUser = () => {
  try {
    return ProfileStore.getState().profile;
  } catch {
    try {
      return JSON.parse(localStorage.getItem("user"));
    } catch {
      return null;
    }
  }
};

export const isAuthenticated = () => {
  try {
    const { profile, access_token } = ProfileStore.getState();
    return Boolean(profile && access_token);
  } catch {
    return Boolean(getTokenFromProfileStore());
  }
};

/** Mirror token/user to legacy keys for older call sites; ProfileStore remains authoritative. */
export const setAuth = (token, user) => {
  if (token) {
    localStorage.setItem("access_token", token);
  } else {
    localStorage.removeItem("access_token");
  }
  if (user) {
    localStorage.setItem("user", JSON.stringify(user));
  } else {
    localStorage.removeItem("user");
  }
};

export const clearAuth = () => {
  localStorage.removeItem("access_token");
  localStorage.removeItem("user");
};

/** Clear only admin session data (not theme, language, or unrelated app prefs). */
export const clearAdminSession = () => {
  try {
    ProfileStore.getState().logout();
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(PROFILE_STORE_KEY);
  } catch {
    // ignore
  }
  clearAuth();
};

/** Drop session cookies and persisted auth keys when credentials are revoked. */
/** Default inactivity logout when general settings are not yet loaded (15 minutes). */
export const DEFAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

const IDLE_TIMEOUT_CACHE_KEY = "rms.idle_timeout_minutes";

/** Cache admin-configured session timeout for idle timer (minutes). */
export function cacheIdleTimeoutMinutes(minutes) {
  try {
    const m = Number(minutes);
    if (Number.isFinite(m) && m >= 5) {
      sessionStorage.setItem(IDLE_TIMEOUT_CACHE_KEY, String(m));
    }
  } catch {
    // ignore
  }
}

/** Resolve idle logout duration from cache or default (not server-authoritative). */
export function getIdleTimeoutMs() {
  try {
    const cached = sessionStorage.getItem(IDLE_TIMEOUT_CACHE_KEY);
    if (cached) {
      const minutes = Number(cached);
      if (Number.isFinite(minutes) && minutes >= 5) {
        return minutes * 60 * 1000;
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_IDLE_TIMEOUT_MS;
}

/** Force logout after client-side idle timeout (clears tokens, redirects to login). */
export function logoutDueToIdle() {
  wipeClientStorage();
  try {
    window.dispatchEvent(new CustomEvent("admin:session-expired"));
  } catch {
    // ignore
  }
  const path = window.location.pathname || "";
  const onLoginRoute = path === "/login" || path.endsWith("/login");
  if (!onLoginRoute) {
    const next = `${window.location.pathname}${window.location.search}`;
    const from = next && next !== "/" ? `&from=${encodeURIComponent(next)}` : "";
    window.location.assign(`/login?reason=idle_timeout${from}`);
  }
}

export function wipeClientStorage() {
  clearAdminSession();
  try {
    ["access_token", "user", PROFILE_STORE_KEY].forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
  try {
    document.cookie.split(";").forEach((part) => {
      const name = part.split("=")[0]?.trim();
      if (!name) return;
      document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
    });
  } catch {
    // ignore
  }
}

export function isAuthApiPath(url = "") {
  const path = String(url).replace(/^\/+/, "").split("?")[0].toLowerCase();
  return /^(auth\/login|auth\/register|auth\/forgot-password|auth\/verify-otp|auth\/reset-password|auth\/two-factor|auth\/login\/verify-otp|auth\/login\/resend-otp)/.test(
    path
  );
}
