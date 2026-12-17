/**
 * Local-time date helpers for stay dates.
 *
 * Stay dates are calendar dates ("YYYY-MM-DD") in the guest's own timezone. Never build them with
 * `toISOString()`: it converts to UTC, so in Cambodia (UTC+7) any time before 07:00 local
 * produces the previous day and every default date lands one day early.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Default length of a stay when the guest has not chosen one (check-in today, 1 night). */
export const DEFAULT_STAY_NIGHTS = 1;

export function formatLocalIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parse "YYYY-MM-DD" as a local calendar date (midnight local time).
 * `new Date('2026-11-11')` would be parsed as UTC, which is the off-by-one trap.
 * Returns null for anything that is not a real calendar date.
 */
export function parseLocalIsoDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const match = ISO_DATE_RE.exec(String(value ?? ''));
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  // Reject overflow such as 2026-02-31 rolling into March.
  if (
    date.getFullYear() !== Number(y) ||
    date.getMonth() !== Number(m) - 1 ||
    date.getDate() !== Number(d)
  ) {
    return null;
  }
  return date;
}

export function addDaysToDate(date, days) {
  const base = typeof date === 'string' ? parseLocalIsoDate(date) : date;
  const result = new Date(base ?? Date.now());
  result.setDate(result.getDate() + days);
  return result;
}

/** Add days to an ISO date string, staying in local time. Returns the input if it is invalid. */
export function addDaysToIso(isoDate, days) {
  const parsed = parseLocalIsoDate(isoDate);
  if (!parsed) return isoDate;
  return formatLocalIsoDate(addDaysToDate(parsed, days));
}

/** Today's date (local) as "YYYY-MM-DD". */
export function todayLocalIso() {
  return formatLocalIsoDate(new Date());
}

/** Must match the API's `resort.timezone`: it validates `check_in >= today` on the resort calendar. */
export const RESORT_TIMEZONE = 'Asia/Phnom_Penh';

/** Today's date on the resort calendar as "YYYY-MM-DD" (independent of the browser timezone). */
export function resortTodayIso(now = new Date()) {
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: RESORT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return formatLocalIsoDate(now);
  }
}

/** True when the ISO date is strictly before today (local). Invalid dates count as stale. */
export function isPastIsoDate(isoDate) {
  if (!parseLocalIsoDate(isoDate)) return true;
  return String(isoDate).slice(0, 10) < todayLocalIso();
}

/** Whole nights between two ISO dates (local calendar days, DST-safe). 0 if invalid. */
export function nightsBetweenLocalIso(checkIn, checkOut) {
  const a = parseLocalIsoDate(checkIn);
  const b = parseLocalIsoDate(checkOut);
  if (!a || !b) return 0;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

/** Standard default stay: check-in today, check-out today + defaultNights (local calendar). */
export function getStandardDefaultStay(defaultNights = DEFAULT_STAY_NIGHTS) {
  const today = new Date();
  const checkIn = formatLocalIsoDate(today);
  const checkOut = formatLocalIsoDate(addDaysToDate(today, defaultNights));
  return {
    checkIn,
    checkOut,
    nights: defaultNights,
  };
}

/**
 * When the guest changes check-in, preserve their customized night count when possible.
 * Returns the next { checkIn, checkOut, nights }.
 */
export function shiftStayForCheckIn(newCheckInIso, oldCheckInIso, oldCheckOutIso) {
  if (!newCheckInIso) return { checkIn: '', checkOut: '', nights: DEFAULT_STAY_NIGHTS };
  if (!parseLocalIsoDate(newCheckInIso)) {
    return { checkIn: newCheckInIso, checkOut: oldCheckOutIso ?? '', nights: DEFAULT_STAY_NIGHTS };
  }

  const currentNights =
    oldCheckInIso && oldCheckOutIso
      ? Math.max(1, nightsBetweenLocalIso(oldCheckInIso, oldCheckOutIso))
      : DEFAULT_STAY_NIGHTS;

  const currentCheckOut = oldCheckOutIso;
  if (!currentCheckOut || String(currentCheckOut).slice(0, 10) <= String(newCheckInIso).slice(0, 10)) {
    const checkOut = addDaysToIso(newCheckInIso, currentNights);
    return {
      checkIn: newCheckInIso,
      checkOut,
      nights: currentNights,
    };
  }

  const newNights = Math.max(1, nightsBetweenLocalIso(newCheckInIso, currentCheckOut));
  return {
    checkIn: newCheckInIso,
    checkOut: currentCheckOut,
    nights: newNights,
  };
}

/**
 * Normalize stay dates for display and API.
 * Past or missing check-in -> standard 1-night default (today -> tomorrow, local).
 */
export function sanitizeStayDates(dates = {}) {
  const todayIso = todayLocalIso();
  const defaultStay = getStandardDefaultStay(1);

  const checkIn = dates?.checkIn ? String(dates.checkIn).slice(0, 10) : '';
  const checkOut = dates?.checkOut ? String(dates.checkOut).slice(0, 10) : '';

  if (!checkIn || !parseLocalIsoDate(checkIn) || checkIn < todayIso) {
    return { ...defaultStay };
  }

  if (!checkOut || !parseLocalIsoDate(checkOut) || checkOut <= checkIn) {
    const outIso = addDaysToIso(checkIn, 1);
    return {
      checkIn,
      checkOut: outIso,
      nights: 1,
    };
  }

  const nights = Math.max(1, nightsBetweenLocalIso(checkIn, checkOut));
  return {
    checkIn,
    checkOut,
    nights,
  };
}
