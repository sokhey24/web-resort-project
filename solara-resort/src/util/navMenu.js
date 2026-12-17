import {
  Camera,
  Compass,
  Leaf,
  MapPin,
  Sparkles,
  Star,
  Utensils,
  Wine,
} from 'lucide-react';
import { parseMarketingList } from './marketingContent.js';

const NAV_ICON_MAP = {
  Utensils,
  Wine,
  Sparkles,
  Compass,
  Camera,
  MapPin,
  Leaf,
  Star,
};

export function resolveNavIcon(name) {
  const key = String(name || '').trim();
  return NAV_ICON_MAP[key] || Compass;
}

/** Bilingual label — prefers KM when language is km and label_km is set. */
export function getNavLabel(item, currentLang = 'en') {
  if (!item || typeof item !== 'object') return '';
  const en = String(item.label_en ?? item.label ?? '').trim();
  const km = String(item.label_km ?? '').trim();
  if (currentLang === 'km' && km) return km;
  return en || km;
}

/** Bilingual description for dropdown sub-items. */
export function getNavDesc(item, currentLang = 'en') {
  if (!item || typeof item !== 'object') return '';
  const en = String(item.desc_en ?? item.sub ?? item.description ?? '').trim();
  const km = String(item.desc_km ?? '').trim();
  if (currentLang === 'km' && km) return km;
  return en || km;
}

function navBilingualText(item, enKey, kmKey, language) {
  if (enKey === 'label_en' && kmKey === 'label_km') {
    return getNavLabel(
      { label_en: item?.[enKey], label_km: item?.[kmKey] },
      language
    );
  }
  if (enKey === 'desc_en' && kmKey === 'desc_km') {
    return getNavDesc(
      { desc_en: item?.[enKey], desc_km: item?.[kmKey] },
      language
    );
  }
  const en = String(item?.[enKey] || '').trim();
  const km = String(item?.[kmKey] || '').trim();
  if (language === 'km') return km || en;
  return en || km;
}

export function isExternalNavPath(path) {
  return /^https?:\/\//i.test(String(path || '').trim());
}

/** Raw CMS rows for navigation / main_menu (null when missing or invalid). */
export function parseNavigationMainMenuRows(grouped) {
  const parsed = parseMarketingList(grouped, 'navigation', 'main_menu');
  return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
}

/** Active state for CMS-managed and legacy Solara routes. */
export function isNavPathActive(path, pathname) {
  const raw = String(path || '').trim();
  if (!raw || isExternalNavPath(raw)) return false;

  const [base] = raw.split('#');

  if (base === '/') return pathname === '/';

  if (base === '/rooms' || base === '/room') {
    return (
      pathname === '/rooms' ||
      pathname.startsWith('/rooms/') ||
      pathname === '/room' ||
      pathname.startsWith('/room/')
    );
  }

  if (
    base === '/facilities' ||
    base === '/branches' ||
    base === '/branch' ||
    base === '/resorts' ||
    base === '/resort' ||
    base === '/locations'
  ) {
    return (
      pathname === '/facilities' ||
      pathname.startsWith('/facilities/') ||
      pathname === '/branches' ||
      pathname.startsWith('/branches/') ||
      pathname === '/branch' ||
      pathname.startsWith('/branch/') ||
      pathname === '/resorts' ||
      pathname.startsWith('/resorts/') ||
      pathname === '/resort' ||
      pathname.startsWith('/resort/') ||
      pathname === '/locations' ||
      pathname.startsWith('/locations/')
    );
  }

  if (base === '/dining' || raw.startsWith('/dining')) {
    return (
      pathname === '/dining' ||
      pathname.startsWith('/dining/') ||
      (raw.includes('#menu') &&
        (pathname === '/dining' || pathname === '/dining/menu' || pathname.startsWith('/dining/menu/')))
    );
  }

  if (base === '/services') {
    return pathname === '/services' || pathname.startsWith('/services/');
  }

  if (base === '/activities') {
    return pathname === '/activities' || pathname.startsWith('/activities/');
  }

  if (base === '/gallery') {
    return pathname === '/gallery' || pathname.startsWith('/gallery/');
  }

  if (base === '/about') {
    return pathname === '/about' || pathname.startsWith('/about/');
  }

  if (base === '/contact') {
    return pathname === '/contact' || pathname.startsWith('/contact/');
  }

  return pathname === base || pathname.startsWith(`${base}/`);
}

function mapDropdownItems(subs, language) {
  const list = Array.isArray(subs) ? subs : [];
  return [...list]
    .sort((a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0))
    .map((sub, index) => {
      if (!sub || typeof sub !== 'object') return null;
      const path = String(sub.path || '').trim();
      if (!path) return null;
      return {
        id: sub.id || `sub-${index}-${path}`,
        path,
        label: getNavLabel(sub, language),
        sub: getNavDesc(sub, language),
        icon: resolveNavIcon(sub.icon),
        isExternal: isExternalNavPath(path),
      };
    })
    .filter(Boolean);
}

function mapCmsNavItem(item, language) {
  if (!item || typeof item !== 'object') return null;

  const isDropdown = Boolean(item.is_dropdown);
  const path = String(item.path || '').trim();
  const dropdownItems = isDropdown
    ? mapDropdownItems(item?.dropdown_items || [], language)
    : [];

  if (!isDropdown && !path) return null;

  if (isDropdown && dropdownItems.length === 0) {
    if (path) {
      return {
        id: item.id || path || item.label_en || 'nav-link',
        label: getNavLabel(item, language) || path,
        path,
        isDropdown: false,
        isExternal: isExternalNavPath(path),
        dropdownItems: [],
      };
    }
    return null;
  }

  if (isDropdown) {
    return {
      id: item.id || item.label_en || 'nav-dropdown',
      label: getNavLabel(item, language) || tFallbackLabel(item),
      path: path || dropdownItems[0]?.path || '/',
      isDropdown: true,
      isExternal: false,
      dropdownItems,
    };
  }

  return {
    id: item.id || path || item.label_en,
    label: getNavLabel(item, language) || path,
    path,
    isDropdown: false,
    isExternal: isExternalNavPath(path),
    dropdownItems: [],
  };
}

function tFallbackLabel(item) {
  return String(item?.label_en || item?.label_km || 'Menu').trim();
}

/**
 * Legacy default navigation (desktop + mobile) when CMS is loading, empty, or invalid.
 */
export function getDefaultMainNavigation({ t }) {
  const serviceDropdown = [
    {
      id: 'fine-dining',
      path: '/dining',
      label: t('nav.diningLounges', 'Fine Dining'),
      sub: t('nav.diningLoungesSub', 'Signature culinary journeys'),
      icon: Utensils,
      isExternal: false,
    },
    {
      id: 'menus',
      path: '/dining#menu-section',
      label: t('nav.foodMenus', 'Menus'),
      sub: t('nav.foodMenusSub', 'A la carte dishes & drinks'),
      icon: Wine,
      isExternal: false,
    },
    {
      id: 'spa',
      path: '/services',
      label: t('nav.spaWellness', 'Spa'),
      sub: t('nav.wellnessSpaSub', 'Holistic treatments & butler care'),
      icon: Sparkles,
      isExternal: false,
    },
    {
      id: 'activities',
      path: '/activities',
      label: t('nav.curatedActivities', 'Activities'),
      sub: t('nav.curatedActivitiesSub', 'Excursions, cruises & adventures'),
      icon: Compass,
      isExternal: false,
    },
    {
      id: 'gallery',
      path: '/gallery',
      label: t('nav.sanctuaryGallery', 'Gallery'),
      sub: t('nav.visualGallerySub', 'Sanctuary architecture in pictures'),
      icon: Camera,
      isExternal: false,
    },
  ];

  return [
    {
      id: 'home',
      label: t('nav.home', 'Home'),
      path: '/',
      isDropdown: false,
      isExternal: false,
      dropdownItems: [],
    },
    {
      id: 'rooms',
      label: t('nav.room', 'Rooms'),
      path: '/rooms',
      isDropdown: false,
      isExternal: false,
      dropdownItems: [],
    },
    {
      id: 'sanctuaries',
      label: t('common.sanctuaries', 'Sanctuaries'),
      path: '/branches',
      isDropdown: false,
      isExternal: false,
      dropdownItems: [],
    },
    {
      id: 'service',
      label: t('nav.service', 'Services'),
      path: '/services',
      isDropdown: true,
      isExternal: false,
      dropdownItems: serviceDropdown,
    },
    {
      id: 'about',
      label: t('nav.aboutUs', 'About Us'),
      path: '/about',
      isDropdown: false,
      isExternal: false,
      dropdownItems: [],
    },
    {
      id: 'contact',
      label: t('nav.contact', 'Contact'),
      path: '/contact',
      isDropdown: false,
      isExternal: false,
      dropdownItems: [],
    },
  ];
}

/**
 * CMS navigation / main_menu with legacy i18n fallback.
 * @param {{ loading?: boolean }} options — when true, always returns defaults (no layout flash).
 */
export function resolveMainNavigation(grouped, { t, language, loading = false } = {}) {
  const defaults = getDefaultMainNavigation({ t });

  if (loading) {
    return defaults;
  }

  const raw = parseNavigationMainMenuRows(grouped);
  if (!raw) {
    return defaults;
  }

  const activeOnly = raw.filter((row) => row && row.is_active !== false);
  const sorted = [...activeOnly].sort(
    (a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0)
  );

  if (sorted.length === 0) {
    return defaults;
  }

  const mapped = sorted
    .map((item) => mapCmsNavItem(item, language))
    .filter(Boolean);

  return mapped.length > 0 ? mapped : defaults;
}

export function isDropdownGroupActive(dropdownItems, pathname) {
  const paths = (dropdownItems || []).map((i) => i.path).filter(Boolean);
  return paths.some((path) => isNavPathActive(path, pathname));
}