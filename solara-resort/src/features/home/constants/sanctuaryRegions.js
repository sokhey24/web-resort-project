/** Sanctuary regions for homepage grouping (Part A). */
export const SANCTUARY_REGIONS = [
  {
    key: 'siem-reap',
    labelKey: 'home.sanctuaries.regionSiemReap',
    defaultLabel: 'Siem Reap',
    match: (haystack) => /siem|angkor/i.test(haystack),
  },
  {
    key: 'kampot',
    labelKey: 'home.sanctuaries.regionKampot',
    defaultLabel: 'Kampot',
    match: (haystack) => /kampot|bokor/i.test(haystack),
  },
  {
    key: 'kep',
    labelKey: 'home.sanctuaries.regionKep',
    defaultLabel: 'Kep',
    match: (haystack) => /\bkep\b/i.test(haystack),
  },
  {
    key: 'koh-rong',
    labelKey: 'home.sanctuaries.regionKohRong',
    defaultLabel: 'Koh Rong',
    match: (haystack) => /rong|sihanouk|island|beach/i.test(haystack),
  },
];

export function branchRegionHaystack(branch) {
  return [branch?.destination, branch?.city, branch?.province, branch?.name, branch?.address]
    .filter(Boolean)
    .join(' ');
}

export function resolveBranchRegionKey(branch) {
  const haystack = branchRegionHaystack(branch);
  const region = SANCTUARY_REGIONS.find((r) => r.match(haystack));
  return region?.key ?? null;
}
