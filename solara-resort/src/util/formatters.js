/**
 * Language-aware count formatters.
 *
 * Khmer has no plural inflection: a number is followed by a classifier
 * (យប់ = nights, នាក់ = people, បន្ទប់ = rooms). English needs singular/plural.
 */

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function formatNights(nights, language = 'en') {
  const n = toCount(nights);
  if (language === 'km') return `${n} យប់`;
  return n === 1 ? '1 Night' : `${n} Nights`;
}

export function formatGuests(count, language = 'en') {
  const n = toCount(count);
  if (language === 'km') return `${n} នាក់`;
  return n === 1 ? '1 Guest' : `${n} Guests`;
}

export function formatRooms(count, language = 'en') {
  const n = toCount(count);
  if (language === 'km') return `${n} បន្ទប់`;
  return n === 1 ? '1 Room' : `${n} Rooms`;
}
