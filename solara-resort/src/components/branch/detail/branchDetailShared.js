import {
  ConciergeBell,
  Waves,
  Leaf,
  Ship,
} from 'lucide-react';

export const SECTION_NAV = [
  { id: 'overview', labelKey: 'resorts.navOverview', fallback: 'Overview' },
  { id: 'reviews', labelKey: 'resorts.navReviews', fallback: 'Reviews' },
  { id: 'accommodations', labelKey: 'resorts.navAccommodations', fallback: 'Accommodations' },
  { id: 'amenities', labelKey: 'resorts.navAmenities', fallback: 'Amenities' },
  { id: 'dining', labelKey: 'resorts.navDining', fallback: 'Dining' },
  { id: 'experiences', labelKey: 'resorts.navExperiences', fallback: 'Experiences' },
  { id: 'location', labelKey: 'resorts.navLocation', fallback: 'Location & Map' },
];

export const PRIVILEGE_TILES = [
  {
    icon: ConciergeBell,
    match: /butler|concierge/i,
    titleKey: 'resorts.privilegeButler',
    titleFallback: 'Dedicated Butler',
    descKey: 'resorts.privilegeButlerDesc',
    descFallback: '24/7 guild care for every resident',
  },
  {
    icon: Waves,
    match: /pool|infinity/i,
    titleKey: 'resorts.privilegePool',
    titleFallback: 'Private Pool',
    descKey: 'resorts.privilegePoolDesc',
    descFallback: 'Temperature-controlled sanctuaries',
  },
  {
    icon: Leaf,
    match: /eco|sustain|green/i,
    titleKey: 'resorts.privilegeEco',
    titleFallback: 'Eco-certified',
    descKey: 'resorts.privilegeEcoDesc',
    descFallback: 'Plastic-free, solar-assisted operations',
  },
  {
    icon: Ship,
    match: /boat|speedboat|transfer/i,
    titleKey: 'resorts.privilegeTransfer',
    titleFallback: 'Speedboat Transfer',
    descKey: 'resorts.privilegeTransferDesc',
    descFallback: 'Seamless VIP arrival coordination',
  },
];

export function buildRatingBars(averageRating) {
  const avg = Math.min(5, Math.max(1, Number(averageRating) || 4.9));
  return [5, 4, 3, 2, 1].map((star) => {
    const distance = Math.abs(star - avg);
    let pct = 12;
    if (star === 5) pct = avg >= 4.7 ? 72 : avg >= 4.3 ? 58 : 42;
    else if (star === 4) pct = avg >= 4.5 ? 22 : 28;
    else if (star === 3) pct = 6;
    else pct = Math.max(1, 8 - distance * 3);
    return { star, pct: Math.min(95, Math.round(pct)) };
  });
}

export function localizedBranchName(branch, language) {
  const km = branch?.name_km || branch?.raw?.name_km;
  if (language === 'km' && km) return km;
  return branch?.name || '';
}

export function localizedDescription(branch, language) {
  if (language === 'km' && branch?.description_km) return branch.description_km;
  return branch?.description || '';
}
