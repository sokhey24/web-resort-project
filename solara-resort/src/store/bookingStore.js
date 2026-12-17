import {
  getStandardDefaultStay,
  sanitizeStayDates,
  todayLocalIso,
} from '../util/dateUtils.js';

const DRAFT_KEY = 'solara_draft';

export const DRAFT_SCHEMA_VERSION = 2;

/** UX-only fields — never used for pricing or availability. */
const DRAFT_PERSIST_OMIT = new Set(['baseRate']);

function todayIsoDate() {
  return todayLocalIso();
}

/** Fresh draft with dates computed now (the module-level constant below is only a startup snapshot). */
export const createEmptyBookingDraft = () => {
  const defaultStay = getStandardDefaultStay(1);
  return {
    version: DRAFT_SCHEMA_VERSION,
    resortId: null,
    resortName: '',
    branchId: null,
    branchName: '',
    roomTypeId: null,
    roomId: null,
    roomIds: [],
    roomSelections: [],
    roomName: '',
    roomImage: '',
    checkIn: defaultStay.checkIn,
    checkOut: defaultStay.checkOut,
    nights: 1,
    isCustomStay: false,
    adults: 2,
    children: 0,
    roomsCount: 1,
    couponCode: '',
  };
};

export const EMPTY_BOOKING_DRAFT = createEmptyBookingDraft();

export function loadBookingDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return createEmptyBookingDraft();

    const parsed = JSON.parse(raw);
    const safe = { ...parsed };
    DRAFT_PERSIST_OMIT.forEach((key) => delete safe[key]);

    const todayIso = todayIsoDate();
    const checkInIso = safe.checkIn ? String(safe.checkIn).slice(0, 10) : '';

    const legacyNonOneNightDefault =
      !safe.isCustomStay && safe.nights != null && Number(safe.nights) !== 1;

    if (
      !safe.version ||
      safe.version < DRAFT_SCHEMA_VERSION ||
      legacyNonOneNightDefault ||
      !checkInIso ||
      checkInIso < todayIso
    ) {
      const freshStay = getStandardDefaultStay(1);
      const migratedDraft = {
        ...createEmptyBookingDraft(),
        ...safe,
        checkIn: freshStay.checkIn,
        checkOut: freshStay.checkOut,
        nights: 1,
        isCustomStay: false,
        version: DRAFT_SCHEMA_VERSION,
      };
      saveBookingDraft(migratedDraft);
      return migratedDraft;
    }

    const stay = sanitizeStayDates({ checkIn: safe.checkIn, checkOut: safe.checkOut });
    const merged = {
      ...createEmptyBookingDraft(),
      ...safe,
      checkIn: stay.checkIn,
      checkOut: stay.checkOut,
      nights: stay.nights,
      version: DRAFT_SCHEMA_VERSION,
      isCustomStay: Boolean(safe.isCustomStay),
    };

    const datesAdjusted =
      String(safe.checkIn).slice(0, 10) !== stay.checkIn ||
      String(safe.checkOut).slice(0, 10) !== stay.checkOut;

    if (datesAdjusted) {
      saveBookingDraft(merged);
    }

    return merged;
  } catch (e) {
    console.warn('Failed to parse booking draft, resetting to default 1-night stay', e);
    return createEmptyBookingDraft();
  }
}

export function saveBookingDraft(draft) {
  try {
    const safe = { ...draft, version: DRAFT_SCHEMA_VERSION };
    DRAFT_PERSIST_OMIT.forEach((key) => delete safe[key]);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(safe));
  } catch {
    // ignore
  }
}

export function clearBookingDraftStorage() {
  try {
    localStorage.removeItem(DRAFT_KEY);
    localStorage.removeItem('solara-booking-draft');
  } catch {
    // ignore
  }
}
