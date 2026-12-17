import { en } from './en.js';
import { km } from './km.js';

export const dictionaries = { en, km };

/** Replace `{key}` placeholders in copy — used by AppContext `t()` vars. */
export function interpolateTranslation(text, vars = {}) {
  if (!text || !vars || typeof text !== 'string') return text;
  let out = text;
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{${key}}`).join(String(value ?? ''));
  }
  return out;
}

export function isTranslationVars(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function getTranslation(lang, path, fallback = '', vars) {
  const dict = dictionaries[lang] || dictionaries.en;
  if (!path) return fallback;

  const parts = path.split('.');
  let current = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = current[part];
    } else {
      // fallback to English if missing in target lang
      let enCurrent = dictionaries.en;
      for (const p of parts) {
        if (enCurrent && typeof enCurrent === 'object' && p in enCurrent) {
          enCurrent = enCurrent[p];
        } else {
          const missing = fallback || path;
          return vars && typeof missing === 'string' ? interpolateTranslation(missing, vars) : missing;
        }
      }
      const enResolved = enCurrent || fallback || path;
      return vars && typeof enResolved === 'string' ? interpolateTranslation(enResolved, vars) : enResolved;
    }
  }

  const resolved = current !== undefined ? current : fallback || path;
  if (vars && typeof resolved === 'string') {
    return interpolateTranslation(resolved, vars);
  }
  return resolved;
}
