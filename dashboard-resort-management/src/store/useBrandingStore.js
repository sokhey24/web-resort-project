import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { request } from "../util/request";
import logoResort from "../assets/image/LogoResort.jpg";

export const FALLBACK_RESORT_NAME = "Solara Resort & Spa";
export const FALLBACK_LOGO_URL = logoResort;

const STORAGE_KEY = "rms-branding";

let inflight = null;

function readCachedBranding() {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const state = parsed?.state ?? parsed;
    const resortName =
      typeof state?.resortName === "string" && state.resortName.trim()
        ? state.resortName.trim()
        : FALLBACK_RESORT_NAME;
    const logoUrl =
      typeof state?.logoUrl === "string" && state.logoUrl.trim() ? state.logoUrl.trim() : null;
    return { resortName, logoUrl };
  } catch {
    return null;
  }
}

const cached = readCachedBranding();

function applyDocumentBranding({ logoUrl, resortName }) {
  if (typeof document === "undefined") return;

  const iconHref = logoUrl || "/LogoResort.jpg";
  let links = document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]');
  if (!links.length) {
    const link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
    links = document.querySelectorAll('link[rel="icon"]');
  }
  links.forEach((link) => {
    link.href = iconHref;
  });

  if (resortName) {
    document.title = resortName;
  }
}

export const useBrandingStore = create(
  persist(
    (set, get) => ({
      resortName: cached?.resortName ?? FALLBACK_RESORT_NAME,
      logoUrl: cached?.logoUrl ?? null,
      loaded: false,
      loading: false,
      error: null,

      /**
       * Load public branding from GET /api/settings/general.
       * Cached logo renders immediately; this refreshes in the background.
       * Pass `{ force: true }` after settings save.
       */
      refreshBranding: async (options = {}) => {
        const force = options === true || options?.force === true;
        if (!force && get().loaded) return get();
        if (inflight) {
          if (!force) return inflight;
          await inflight;
        }

        set({ loading: true, error: null });
        inflight = (async () => {
          try {
            const res = await request("settings/general", "get");
            if (res?.errors) {
              set({
                loading: false,
                error: res.errors?.message ?? "Unable to load branding",
              });
              return get();
            }

            const row = res?.data ?? res ?? {};
            const next = {
              resortName: row.resort_name?.trim() || FALLBACK_RESORT_NAME,
              logoUrl: row.logo_url || null,
              loaded: true,
              loading: false,
              error: null,
            };
            set(next);
            applyDocumentBranding(next);
            return get();
          } catch (err) {
            set({
              loading: false,
              error: err?.message ?? "Unable to load branding",
            });
            return get();
          } finally {
            inflight = null;
          }
        })();

        return inflight;
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        resortName: state.resortName,
        logoUrl: state.logoUrl,
      }),
    },
  ),
);
