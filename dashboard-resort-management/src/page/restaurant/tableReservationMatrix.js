import dayjs from "dayjs";

export const DINNER_SLOTS = ["17:00", "18:00", "19:00", "20:00", "21:00"];

const ZONE_ORDER = ["Indoor", "Terrace", "VIP"];
const ACTIVE = new Set(["pending", "confirmed", "seated"]);

export function tableZone(location) {
  const loc = String(location || "").toLowerCase();
  if (loc.includes("vip") || loc.includes("private")) return "VIP";
  if (
    loc.includes("terrace")
    || loc.includes("outdoor")
    || loc.includes("patio")
    || loc.includes("garden")
  ) {
    return "Terrace";
  }
  return "Indoor";
}

export function groupTablesByZone(tables) {
  const groups = new Map(ZONE_ORDER.map((z) => [z, []]));
  (tables ?? []).forEach((t) => {
    const zone = tableZone(t.location);
    if (!groups.has(zone)) groups.set(zone, []);
    groups.get(zone).push(t);
  });
  ZONE_ORDER.forEach((z) => {
    groups.get(z)?.sort((a, b) => String(a.table_number).localeCompare(String(b.table_number), undefined, { numeric: true }));
  });
  return ZONE_ORDER.map((zone) => ({ zone, tables: groups.get(zone) ?? [] })).filter((g) => g.tables.length > 0);
}

function slotKeyFromReservedAt(reservedAt) {
  if (!reservedAt) return null;
  const d = dayjs(reservedAt);
  if (!d.isValid()) return null;
  const hour = d.hour();
  const match = DINNER_SLOTS.find((s) => Number(s.split(":")[0]) === hour);
  if (match) return match;
  const minutes = hour * 60 + d.minute();
  let best = DINNER_SLOTS[0];
  for (const slot of DINNER_SLOTS) {
    const sm = Number(slot.split(":")[0]) * 60;
    if (sm <= minutes) best = slot;
  }
  return best;
}

export function reservationsForMatrixDay(reservations, dayIso) {
  return (reservations ?? []).filter((r) => {
    if (!ACTIVE.has(String(r.status || "").toLowerCase())) return false;
    const d = dayjs(r.reserved_at);
    return d.isValid() && d.format("YYYY-MM-DD") === dayIso;
  });
}

function reservationTableId(row) {
  return row?.restaurant_table_id ?? row?.table?.id ?? null;
}

/** Pairs of reservation ids on the same table within 2 hours — conflict set. */
export function conflictReservationIds(reservations) {
  const ids = new Set();
  const list = reservations ?? [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i];
      const b = list[j];
      if (Number(reservationTableId(a)) !== Number(reservationTableId(b))) continue;
      const t1 = dayjs(a.reserved_at);
      const t2 = dayjs(b.reserved_at);
      if (!t1.isValid() || !t2.isValid()) continue;
      if (Math.abs(t1.diff(t2, "minute")) < 120) {
        ids.add(a.id);
        ids.add(b.id);
      }
    }
  }
  return ids;
}

export function cellReservations(tableId, slot, dayReservations) {
  return dayReservations.filter((r) => {
    if (Number(reservationTableId(r)) !== Number(tableId)) return false;
    return slotKeyFromReservedAt(r.reserved_at) === slot;
  });
}

export function guestLabel(r) {
  return r.guest_name || r.user?.name || "Guest";
}

export function paxLabel(r) {
  return r.guests ?? r.guest_count ?? "—";
}