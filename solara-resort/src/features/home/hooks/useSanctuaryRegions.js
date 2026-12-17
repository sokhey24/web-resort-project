import { useEffect, useMemo, useState } from 'react';

function cityKey(city) {
  return String(city).trim().toLowerCase().replace(/\s+/g, '-');
}

function branchCity(branch) {
  return (branch?.city || branch?.destination || '').trim();
}

/**
 * Groups published branches by city for homepage sanctuary tabs (API-driven).
 */
export function useSanctuaryRegions(catalogBranches) {
  const activeRegions = useMemo(() => {
    const byCity = new Map();

    catalogBranches.forEach((branch) => {
      const city = branchCity(branch);
      if (!city) return;
      const key = cityKey(city);
      if (!byCity.has(key)) {
        byCity.set(key, {
          key,
          labelKey: null,
          defaultLabel: city,
          branches: [],
        });
      }
      byCity.get(key).branches.push(branch);
    });

    const cityRegions = Array.from(byCity.values()).sort((a, b) =>
      a.defaultLabel.localeCompare(b.defaultLabel)
    );

    if (cityRegions.length === 0) {
      return [];
    }

    if (cityRegions.length === 1) {
      return cityRegions;
    }

    return [
      {
        key: 'all',
        labelKey: 'home.sanctuaries.regionAll',
        defaultLabel: 'All',
        branches: catalogBranches,
      },
      ...cityRegions,
    ];
  }, [catalogBranches]);

  const [sanctuaryRegionKey, setSanctuaryRegionKey] = useState('all');

  useEffect(() => {
    if (activeRegions.length === 0) return;
    const stillValid = activeRegions.some((r) => r.key === sanctuaryRegionKey);
    if (!stillValid) {
      setSanctuaryRegionKey(activeRegions[0].key);
    }
  }, [activeRegions, sanctuaryRegionKey]);

  const regionBranches = useMemo(() => {
    const region = activeRegions.find((r) => r.key === sanctuaryRegionKey);
    if (region?.branches?.length) return region.branches;
    return catalogBranches;
  }, [activeRegions, sanctuaryRegionKey, catalogBranches]);

  const branchesByRegion = useMemo(() => {
    const map = new Map(activeRegions.map((r) => [r.key, r.branches]));
    const unassigned = catalogBranches.filter((b) => !branchCity(b));
    return { map, unassigned };
  }, [activeRegions, catalogBranches]);

  return {
    sanctuaryRegionKey,
    setSanctuaryRegionKey,
    branchesByRegion,
    activeRegions,
    regionBranches,
  };
}
