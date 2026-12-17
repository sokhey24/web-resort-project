import {
  abandonServerPendingCheckouts,
  fetchPendingCheckoutBookings,
} from '../services/api/bookingApi.js';
import {
  clearPendingCheckoutBookingId,
  setPendingCheckoutBookingId,
} from './checkoutSession.js';

function normalizeIsoDate(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function sortedRoomIds(roomIds) {
  return [...(roomIds || [])].map((id) => Number(id)).filter((id) => id > 0).sort((a, b) => a - b);
}

/** True when a server pending-checkout row matches the current cart selection. */
export function pendingCheckoutMatchesSelection(row, { roomIds, checkIn, checkOut }) {
  if (!row || !checkIn || !checkOut) return false;
  const a = sortedRoomIds(roomIds);
  const b = sortedRoomIds(row.room_ids);
  if (a.length === 0 || a.length !== b.length || a.some((id, i) => id !== b[i])) {
    return false;
  }
  return (
    normalizeIsoDate(row.check_in) === normalizeIsoDate(checkIn) &&
    normalizeIsoDate(row.check_out) === normalizeIsoDate(checkOut)
  );
}

/**
 * Restore pending checkout id from the API when sessionStorage was cleared.
 * Returns the matching booking id when an active hold exists.
 */
export async function syncPendingCheckoutForSelection({ roomIds, checkIn, checkOut } = {}) {
  try {
    const rows = await fetchPendingCheckoutBookings();
    const list = Array.isArray(rows) ? rows : [];
    const match = list.find(
      (row) =>
        row?.checkout_hold_active &&
        pendingCheckoutMatchesSelection(row, { roomIds, checkIn, checkOut })
    );
    if (match?.id) {
      setPendingCheckoutBookingId(match.id);
      return Number(match.id);
    }
    return null;
  } catch {
    return null;
  }
}

/** Abandon guest pending checkouts on the server (optional except id). */
export async function releaseServerPendingCheckoutsExcept(
  exceptBookingId = null,
  reason = 'Guest updated checkout selection'
) {
  await abandonServerPendingCheckouts({
    exceptBookingId: exceptBookingId ? Number(exceptBookingId) : null,
    reason,
  });
  if (!exceptBookingId) {
    clearPendingCheckoutBookingId();
  }
}