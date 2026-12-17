import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ProfileStore } from "../store/ProfileStore";
import { useLanguageStore } from "../store/useLanguageStore";
import { useDashboardUiTranslationStore } from "../store/useDashboardUiTranslationStore";
import { fetchUiTranslations } from "../util/request";
import { getToken, isAuthenticated } from "../util/auth";
import {
  clearCachedDictionary,
  flattenGrouped,
  readCachedDictionary,
  resolveDashboardCustomText,
  writeCachedDictionary,
} from "./dashboardTranslationRuntime";

const DashboardTranslationContext = createContext(null);

function applyDictionary(byKey, grouped) {
  writeCachedDictionary(byKey);
  if (grouped) {
    useDashboardUiTranslationStore.getState().applyGrouped(grouped);
  } else {
    const regrouped = {};
    Object.values(byKey).forEach((row) => {
      const group = row.key?.includes(".") ? row.key.split(".")[0] : "common";
      if (!regrouped[group]) regrouped[group] = [];
      regrouped[group].push({
        ...row,
        text_en: row.custom_text_en || row.default_text_en,
      });
    });
    useDashboardUiTranslationStore.getState().applyGrouped(regrouped);
  }
}

export function DashboardTranslationProvider({ children }) {
  const profile = ProfileStore((s) => s.profile);
  const language = useLanguageStore((s) => s.language);
  const [byKey, setByKey] = useState(() => readCachedDictionary());
  const [ready, setReady] = useState(false);

  const setDictionary = useCallback((nextByKey, grouped = null) => {
    setByKey(nextByKey);
    applyDictionary(nextByKey, grouped);
  }, []);

  const refreshTranslations = useCallback(async () => {
    if (!isAuthenticated() || !getToken()) {
      return readCachedDictionary();
    }
    const res = await fetchUiTranslations();
    if (res?.errors) {
      throw new Error(res.errors?.message ?? "Unable to load UI translations");
    }
    const grouped = res?.data ?? res;
    const flat = flattenGrouped(grouped);
    setDictionary(flat, grouped);
    return flat;
  }, [setDictionary]);

  useEffect(() => {
    if (!profile || !getToken()) {
      setReady(true);
      return;
    }

    const cached = readCachedDictionary();
    if (Object.keys(cached).length) {
      setDictionary(cached, null);
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetchUiTranslations();
        if (cancelled || res?.errors) return;
        const grouped = res?.data ?? res;
        setDictionary(flattenGrouped(grouped), grouped);
      } catch {
        /* keep cache */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [profile, setDictionary]);

  useEffect(() => {
    if (!profile) {
      clearCachedDictionary();
      setByKey({});
    }
  }, [profile]);

  const t = useCallback(
    (key, fallbackDefault = "") =>
      resolveDashboardCustomText(byKey, language, key, fallbackDefault),
    [byKey, language]
  );

  const value = useMemo(
    () => ({
      t,
      byKey,
      ready,
      refreshTranslations,
      language,
    }),
    [t, byKey, ready, refreshTranslations, language]
  );

  return (
    <DashboardTranslationContext.Provider value={value}>
      {children}
    </DashboardTranslationContext.Provider>
  );
}

export function useDashboardTranslation() {
  const ctx = useContext(DashboardTranslationContext);
  if (!ctx) {
    throw new Error("useDashboardTranslation must be used within DashboardTranslationProvider");
  }
  return ctx;
}

/** Optional hook for components that may render outside the provider (e.g. tests). */
export function useDashboardTranslationOptional() {
  return useContext(DashboardTranslationContext);
}

export { resolveDashboardCustomText, flattenGrouped };