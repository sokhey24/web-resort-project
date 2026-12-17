const STORAGE_KEY = "solara_dashboard_ui_translations_v1";

export function flattenGrouped(grouped) {
  const map = {};
  if (!grouped || typeof grouped !== "object") return map;
  Object.values(grouped).forEach((items) => {
    if (!Array.isArray(items)) return;
    items.forEach((row) => {
      if (row?.key) {
        map[row.key] = {
          key: row.key,
          default_text_en: row.default_text_en ?? "",
          custom_text_en: row.custom_text_en ?? null,
          custom_text_km: row.custom_text_km ?? null,
        };
      }
    });
  });
  return map;
}

export function readCachedDictionary() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed?.byKey && typeof parsed.byKey === "object" ? parsed.byKey : {};
  } catch {
    return {};
  }
}

export function writeCachedDictionary(byKey) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ byKey, savedAt: Date.now() })
    );
  } catch {
    /* quota / private mode */
  }
}

export function clearCachedDictionary() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * @param {Record<string, { custom_text_en?: string|null, custom_text_km?: string|null }>} byKey
 */
export function resolveDashboardCustomText(byKey, language, key, fallbackDefault = "") {
  if (!key) return fallbackDefault;
  const row = byKey[key];
  if (!row) return fallbackDefault;
  const en = typeof row.custom_text_en === "string" ? row.custom_text_en.trim() : "";
  const km = typeof row.custom_text_km === "string" ? row.custom_text_km.trim() : "";
  if (language === "km" && km) return km;
  if (language === "en" && en) return en;
  return fallbackDefault;
}

export { STORAGE_KEY };