import { normalizeRoomIds } from './roomIds.js';

export const REPLACE_ROOM_SESSION_KEY = 'solara_replace_room_id';
export const ARCHIVED_BOOKING_DRAFT_KEY = 'solara_draft_archived';
export const BOOKING_WIZARD_STEP_SESSION_KEY = 'solara_booking_step';

export function getBookingWizardStep() {
  try {
    const raw = sessionStorage.getItem(BOOKING_WIZARD_STEP_SESSION_KEY);
    const step = Number(raw);
    return step >= 1 && step <= 4 ? step : null;
  } catch {
    return null;
  }
}

export function setBookingWizardStep(step) {
  try {
    const num = Number(step);
    if (num >= 1 && num <= 4) {
      sessionStorage.setItem(BOOKING_WIZARD_STEP_SESSION_KEY, String(num));
    } else {
      sessionStorage.removeItem(BOOKING_WIZARD_STEP_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

export function clearBookingWizardStep() {
  setBookingWizardStep(null);
}

export function getReplacingRoomId() {
  try {
    const raw = sessionStorage.getItem(REPLACE_ROOM_SESSION_KEY);
    const id = Number(raw);
    return id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function setReplacingRoomId(roomId) {
  try {
    const id = Number(roomId);
    if (id > 0) {
      sessionStorage.setItem(REPLACE_ROOM_SESSION_KEY, String(id));
    } else {
      sessionStorage.removeItem(REPLACE_ROOM_SESSION_KEY);
    }
  } catch {
    // ignore
  }
}

export function clearReplacingRoomId() {
  setReplacingRoomId(null);
}

export function parseReplaceRoomIdFromSearch(searchParams) {
  const sp =
    searchParams instanceof URLSearchParams
      ? searchParams
      : new URLSearchParams(searchParams || '');
  const raw = sp.get('replaceRoomId') || sp.get('replace_room_id');
  const id = raw ? Number(raw) : null;
  return id > 0 ? id : null;
}

export function resolveRoomBranchId(room) {
  if (!room) return null;
  const id =
    room.branchId ??
    room.raw?.branch_id ??
    room.raw?.branch?.id ??
    null;
  const num = Number(id);
  return num > 0 ? num : null;
}

export function draftHasSelectedRooms(draft) {
  return normalizeRoomIds(draft).length > 0;
}

/**
 * Keep roomId / roomIds / roomSelections in sync. Pass explicit roomIds when mutating selections.
 */
export function syncDraftRoomFields(draft, roomIds, roomSelections) {
  const hasExplicitIds = arguments.length >= 2;
  const cleanRoomIds = hasExplicitIds
    ? (Array.isArray(roomIds) ? roomIds.map((id) => Number(id)).filter((id) => id > 0) : [])
    : normalizeRoomIds(draft);

  const hasExplicitSelections = arguments.length >= 3;
  const cleanSelections = hasExplicitSelections
    ? (Array.isArray(roomSelections) ? roomSelections : [])
    : Array.isArray(draft?.roomSelections)
      ? draft.roomSelections
      : [];

  if (cleanRoomIds.length === 0) {
    return {
      ...draft,
      roomId: null,
      roomIds: [],
      roomSelections: [],
      roomsCount: 0,
      roomName: '',
      roomImage: '',
    };
  }

  return {
    ...draft,
    roomId: cleanRoomIds[0] ?? null,
    roomIds: cleanRoomIds,
    roomSelections: cleanSelections,
    roomsCount: cleanRoomIds.length,
  };
}

/** True when both sides have a branch id and they differ. */
export function isCrossBranchSelection(draft, roomBranchId) {
  const draftBranch = Number(draft?.branchId);
  const nextBranch = Number(roomBranchId);
  if (!draftHasSelectedRooms(draft)) return false;
  if (!draftBranch || !nextBranch) return false;
  return draftBranch !== nextBranch;
}

export function archiveBookingDraftSnapshot(draft) {
  try {
    if (!draft || !draftHasSelectedRooms(draft)) return;
    localStorage.setItem(ARCHIVED_BOOKING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

export function loadArchivedBookingDraftSnapshot() {
  try {
    const raw = localStorage.getItem(ARCHIVED_BOOKING_DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearArchivedBookingDraftSnapshot() {
  try {
    localStorage.removeItem(ARCHIVED_BOOKING_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function parseRoomIdsFromSearch(searchParams) {
  const sp =
    searchParams instanceof URLSearchParams
      ? searchParams
      : new URLSearchParams(searchParams || '');

  const multiRaw = sp.get('roomIds') || sp.get('room_ids');
  if (multiRaw) {
    const ids = multiRaw
      .split(',')
      .map((part) => Number(String(part).trim()))
      .filter((id) => id > 0);
    if (ids.length) return [...new Set(ids)];
  }

  const singleRaw = sp.get('roomId') || sp.get('room');
  const single = singleRaw ? Number(singleRaw) : null;
  if (single > 0) return [single];

  return [];
}

export function buildRoomsChangePath({ branchId, replaceRoomId, checkIn, checkOut, adults, children }) {
  const params = new URLSearchParams();
  if (branchId) params.set('branchId', String(branchId));
  if (replaceRoomId) params.set('replaceRoomId', String(replaceRoomId));
  if (checkIn) params.set('checkIn', checkIn);
  if (checkOut) params.set('checkOut', checkOut);
  if (adults) params.set('adults', String(adults));
  if (children != null && children !== '') params.set('children', String(children));
  const qs = params.toString();
  return qs ? `/rooms?${qs}` : '/rooms';
}

export function buildRoomsAddPath({ branchId, checkIn, checkOut, adults, children }) {
  const params = new URLSearchParams();
  if (branchId) params.set('branchId', String(branchId));
  if (checkIn) params.set('checkIn', checkIn);
  if (checkOut) params.set('checkOut', checkOut);
  if (adults) params.set('adults', String(adults));
  if (children != null && children !== '') params.set('children', String(children));
  const qs = params.toString();
  return qs ? `/rooms?${qs}` : '/rooms';
}
