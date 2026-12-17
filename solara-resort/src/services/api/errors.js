import { getTranslation } from '../../i18n/index.js';

/**
 * Known Laravel validation / business messages -> i18n keys under `errors.*`.
 * `capture` (optional) pulls a value out of the server text for `{amount}`-style placeholders.
 */
const KNOWN_MESSAGES = [
  { test: /promo code is not recognised/i, key: 'errors.couponNotRecognised' },
  { test: /promo code has expired/i, key: 'errors.couponExpired' },
  { test: /promo code is not yet active/i, key: 'errors.couponNotActive' },
  { test: /promo code is no longer active/i, key: 'errors.couponInactive' },
  {
    test: /promo code requires a food order subtotal of at least\s*[^\d\s]?\s*([\d.,]*\d)/i,
    key: 'errors.couponMinOrderFood',
    placeholder: 'amount',
  },
  {
    test: /promo code requires a room subtotal of at least\s*[^\d\s]?\s*([\d.,]*\d)/i,
    key: 'errors.couponMinOrder',
    placeholder: 'amount',
  },
  { test: /promo code has reached its usage limit/i, key: 'errors.couponLimitReached' },
  { test: /already used this promo code/i, key: 'errors.couponAlreadyUsed' },
  { test: /voucher is only valid for room bookings/i, key: 'errors.couponRoomsOnly' },
  { test: /voucher is only valid for restaurant dining/i, key: 'errors.couponRestaurantOnly' },
  { test: /promo code is not valid at this location/i, key: 'errors.couponWrongBranch' },
  {
    test: /room service is only available for confirmed or in-house stays/i,
    key: 'dining.chargeToRoomNotInHouse',
  },
  {
    test: /charge to room requires an active in-house booking/i,
    key: 'dining.chargeToRoomNoStay',
  },
  { test: /^booking not found\.?$/i, key: 'dining.chargeToRoomBookingNotFound' },
  { test: /check[ _-]?in (?:date|field) must be a date after today/i, key: 'errors.checkinAfterToday' },
  { test: /check[ _-]?out (?:date|field) must be a date after check[ _-]?in/i, key: 'errors.checkoutAfterCheckin' },
  { test: /^invalid credentials\.?$/i, key: 'errors.invalidCredentials' },
];

/** Active UI language without needing React context (set on <html lang> by AppProvider). */
function currentLanguage() {
  if (typeof document !== 'undefined') {
    const lang = document.documentElement.getAttribute('lang');
    if (lang === 'km' || lang === 'en') return lang;
  }
  return 'en';
}

/** Translate outside React (hooks/services) using the active <html lang>. */
export function tCurrent(path, fallback = '') {
  return getTranslation(currentLanguage(), path, fallback);
}

function resolveTranslator(t) {
  if (typeof t === 'function') return t;
  const lang = currentLanguage();
  return (path, fallback = '') => getTranslation(lang, path, fallback);
}

/**
 * Translate a known server message. Returns the original text when it is not recognised
 * (so unknown, already-human messages are never lost).
 */
export function localizeApiMessage(message, t) {
  if (typeof message !== 'string' || !message) return message;
  const translate = resolveTranslator(t);

  for (const rule of KNOWN_MESSAGES) {
    const match = message.match(rule.test);
    if (!match) continue;
    let text = translate(rule.key, message);
    if (rule.placeholder && match[1]) {
      text = text.replace(`{${rule.placeholder}}`, match[1]);
    }
    return text;
  }
  return message;
}

function firstFieldError(errors) {
  if (!errors || typeof errors !== 'object') return null;
  const firstKey = Object.keys(errors)[0];
  const first = firstKey ? errors[firstKey] : null;
  if (Array.isArray(first) && first[0]) return first[0];
  if (typeof first === 'string') return first;
  return null;
}

/**
 * Resolve a user-facing message from an API error.
 *
 * Second argument is either a translate function `t` (preferred — errors are localized
 * and the default fallback is localized too) or, for older call sites, a fallback string.
 * A third argument `t` may accompany a string fallback.
 */
export function getApiErrorMessage(error, tOrFallback, maybeT) {
  const t = typeof tOrFallback === 'function' ? tOrFallback : maybeT;
  const translate = resolveTranslator(t);
  const fallback =
    typeof tOrFallback === 'string' && tOrFallback ? tOrFallback : translate('errors.generic', 'Something went wrong. Please try again.');

  const response = error?.response;
  if (!response) {
    return error?.message === 'Network Error'
      ? translate('errors.network', 'Cannot connect to the server. Please check your connection and try again.')
      : fallback;
  }

  const data = response.data;
  const messages = [
    data?.message && typeof data.message === 'string' ? data.message : null,
    firstFieldError(data?.errors),
  ].filter(Boolean);

  // Prefer a message we can translate; otherwise keep the server's own wording.
  for (const message of messages) {
    const localized = localizeApiMessage(message, t);
    if (localized !== message) return localized;
  }
  if (messages.length) return messages[0];

  if (response.status === 401) return translate('errors.unauthorized', 'Invalid email or password.');
  if (response.status === 403) return translate('errors.forbidden', 'You do not have permission to sign in here.');
  if (response.status === 422) return translate('errors.validation', 'Please check your information and try again.');
  if (response.status === 429) return translate('errors.tooManyAttempts', 'Too many attempts. Please wait and try again.');
  if (response.status === 409) {
    return translate(
      'errors.roomNoLongerAvailable',
      'One or more rooms are no longer available. Please choose different dates or another room.'
    );
  }

  return fallback;
}

export function getValidationFieldErrors(error, t) {
  const errors = error?.response?.data?.errors;
  if (!errors || typeof errors !== 'object') return {};
  const out = {};
  Object.keys(errors).forEach((key) => {
    const val = errors[key];
    const message = Array.isArray(val) ? val[0] : val;
    out[key] = localizeApiMessage(message, t);
  });
  return out;
}
