/** Fixed room category pills — matched against mapped room `type` names from the API. */
export const ROOM_TYPE_CATEGORIES = [
  { id: '', labelKey: 'rooms.categoryAll', defaultLabel: 'All Rooms' },
  { id: 'villa', labelKey: 'rooms.categoryVillas', defaultLabel: 'Villas' },
  { id: 'suite', labelKey: 'rooms.categorySuites', defaultLabel: 'Suites' },
  { id: 'bungalow', labelKey: 'rooms.categoryBungalows', defaultLabel: 'Bungalows' },
];

export function branchOptionHaystack(opt) {
  const b = opt?.branch;
  return [b?.name, b?.city, b?.destination, b?.address, opt?.destination, opt?.label]
    .filter(Boolean)
    .join(' ');
}

/** Branch filters from `useSearchDestinationOptions()` / customer branches API only. */
export function resolveBranchPillsFromApi(branchOptions = []) {
  const withBranch = branchOptions.filter((o) => o.branchId);
  return [
    {
      id: 'all',
      labelKey: 'branches.sanctuaryTypeAll',
      defaultLabel: 'All Sanctuaries',
      branchId: '',
      destination: '',
    },
    ...withBranch.map((o) => ({
      id: String(o.branchId),
      branchId: String(o.branchId),
      destination: o.destination || o.branch?.city || '',
      labelKey: '',
      defaultLabel: o.label || o.branch?.name || String(o.branchId),
    })),
  ];
}

export function resolveRoomBranchPills(branchOptions = []) {
  return resolveBranchPillsFromApi(branchOptions);
}

export function roomMatchesCategory(room, categoryId) {
  if (!categoryId) return true;
  const typeName = String(room?.type || '').toLowerCase();
  if (categoryId === 'villa') return /villa/.test(typeName);
  if (categoryId === 'suite') return /suite/.test(typeName);
  if (categoryId === 'bungalow') return /bungalow/.test(typeName);
  return true;
}

export function roomGuestRating(room) {
  return Number(room?.raw?.resort?.rating ?? room?.raw?.rating ?? 0);
}

export function sortRoomsClient(rooms, sort) {
  const list = [...rooms];
  if (sort === 'price-asc') {
    return list.sort((a, b) => a.pricePerNight - b.pricePerNight);
  }
  if (sort === 'price-desc') {
    return list.sort((a, b) => b.pricePerNight - a.pricePerNight);
  }
  if (sort === 'rating') {
    return list.sort((a, b) => roomGuestRating(b) - roomGuestRating(a));
  }
  if (sort === 'type-asc') {
    return list.sort((a, b) =>
      String(a?.type || '').localeCompare(String(b?.type || ''), undefined, { sensitivity: 'base' })
    );
  }
  return list;
}

export function resolveRoomBedTypeLabel(room) {
  const bedType = room?.bedType;
  if (bedType) return bedType;
  return '';
}

/** Capacity filter pills from active room types (stable when list is server-filtered). */
export function guestCapacityFilterOptionsFromRoomTypes(roomTypes = [], t) {
  const caps = new Set();
  (roomTypes || []).forEach((rt) => {
    const n = Number(rt?.max_occupancy ?? rt?.maxOccupancy ?? 0);
    if (n > 0) caps.add(n);
  });
  const sorted = Array.from(caps).sort((a, b) => a - b);
  if (!sorted.length) {
    return [{ value: 0, label: t('rooms.anyCapacity', 'Any capacity') }];
  }
  return [
    { value: 0, label: t('rooms.anyCapacity', 'Any capacity') },
    ...sorted.map((n) => ({
      value: n,
      label: t('rooms.minGuests', 'At least {n} guests').replace('{n}', String(n)),
    })),
  ];
}

/** Bed types from active room types catalogue metadata. */
export function bedTypeFilterOptionsFromRoomTypes(roomTypes = []) {
  const set = new Set();
  (roomTypes || []).forEach((rt) => {
    const label = rt?.bed_type ?? rt?.bedType;
    if (label) set.add(String(label).trim());
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/** Distinct guest capacity values present on loaded catalogue rows. */
export function guestCapacityFilterOptions(rooms = [], t) {
  const caps = new Set();
  rooms.forEach((room) => {
    const n = Number(room?.capacity?.adults ?? 0);
    if (n > 0) caps.add(n);
  });
  const sorted = Array.from(caps).sort((a, b) => a - b);
  return [
    { value: 0, label: t('rooms.anyCapacity', 'Any capacity') },
    ...sorted.map((n) => ({
      value: n,
      label: t('rooms.minGuests', 'At least {n} guests').replace('{n}', String(n)),
    })),
  ];
}

export function pillDisplayLabel(pill, t) {
  if (pill?.labelKey) {
    return t(pill.labelKey, pill.defaultLabel);
  }
  return pill?.defaultLabel || '';
}

export function isRoomBranchPillActive(pill, criteria) {
  if (pill.id === 'all') {
    return !criteria?.branchId && !criteria?.destination && !criteria?.region;
  }
  if (criteria?.branchId && pill.branchId) {
    return String(criteria.branchId) === String(pill.branchId);
  }
  if (criteria?.destination && pill.destination) {
    const dest = criteria.destination.toLowerCase();
    const pillDest = pill.destination.toLowerCase();
    return dest.includes(pillDest) || pillDest.includes(dest);
  }
  return false;
}
