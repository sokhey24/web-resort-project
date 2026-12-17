/** Sanctuary experience categories for branch listing filters. */
export const SANCTUARY_TYPE_PILLS = [
  {
    id: '',
    labelKey: 'branches.sanctuaryTypeAll',
    defaultLabel: 'All Sanctuaries',
  },
  {
    id: 'riverside-heritage',
    labelKey: 'branches.sanctuaryTypeRiverside',
    defaultLabel: 'Riverside & Heritage',
  },
  {
    id: 'island-beach',
    labelKey: 'branches.sanctuaryTypeIsland',
    defaultLabel: 'Island & Beach',
  },
  {
    id: 'eco-wellness',
    labelKey: 'branches.sanctuaryTypeEco',
    defaultLabel: 'Eco-Wellness',
  },
];

function branchHaystack(branch) {
  return [
    branch?.destination,
    branch?.city,
    branch?.province,
    branch?.name,
    branch?.address,
    branch?.description,
    branch?.tagline,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function sanctuaryTypeFromRegionGroup(group) {
  const key = String(group || '').trim().toLowerCase();
  if (key === 'coastal') return 'island-beach';
  if (key === 'highland') return 'eco-wellness';
  if (key === 'cultural' || key === 'riverside') return 'riverside-heritage';
  return '';
}

export function getBranchSanctuaryType(branch) {
  const fromGroup = sanctuaryTypeFromRegionGroup(
    branch?.regionGroup ?? branch?.raw?.region_group
  );
  if (fromGroup) return fromGroup;

  const text = branchHaystack(branch);
  if (/rong|sihanouk|island|beach|coast|shore|\bkep\b/.test(text)) {
    return 'island-beach';
  }
  if (/bokor|mountain|wellness|eco|forest|jungle|mindful|sky|sanctuary/.test(text)) {
    return 'eco-wellness';
  }
  if (/kampot|siem|angkor|heritage|riverside|mekong|phnom penh|temple/.test(text)) {
    return 'riverside-heritage';
  }
  return '';
}

export function sanctuaryTypeFromDestination(destination) {
  if (!destination) return '';
  return getBranchSanctuaryType({ city: destination, destination });
}

export function branchMatchesSanctuaryType(branch, typeId) {
  if (!typeId) return true;
  return getBranchSanctuaryType(branch) === typeId;
}

export function normalizeSanctuaryTypeParam(raw) {
  if (!raw) return '';
  const key = String(raw).trim().toLowerCase();
  const aliases = {
    island: 'island-beach',
    eco: 'eco-wellness',
    wellness: 'eco-wellness',
    riverside: 'riverside-heritage',
    heritage: 'riverside-heritage',
  };
  return aliases[key] || key;
}

export function resolveActiveSanctuaryType(criteria) {
  if (criteria?.sanctuaryType) {
    return normalizeSanctuaryTypeParam(criteria.sanctuaryType);
  }
  if (criteria?.region) {
    return normalizeSanctuaryTypeParam(criteria.region);
  }
  return '';
}

export function isSanctuaryTypePillActive(pillId, criteria) {
  if (criteria?.branchId) {
    return pillId === '';
  }
  const activeType = resolveActiveSanctuaryType(criteria);
  if (pillId === '') {
    return !activeType;
  }
  return activeType === pillId;
}
