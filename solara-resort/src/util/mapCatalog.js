import { resolveStorageUrl } from './media.js';
import { MARKETING_IMAGES } from '../constants/marketingImages.js';

/** Neutral placeholder when the API omits media (not a catalogue fixture). */
export const CATALOG_IMAGE_PLACEHOLDER = null;

function mediaVersionTag(row) {
  if (!row?.updated_at) return '';
  const ts = new Date(row.updated_at).getTime();
  return Number.isFinite(ts) ? String(ts) : '';
}

/** Bust browser/CDN caches when the branch row changes but the storage path stays the same. */
export function withMediaCacheBuster(url, versionTag) {
  if (!url) return null;
  if (!versionTag) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${versionTag}`;
}

function facilityNames(facilities) {
  if (!Array.isArray(facilities)) return [];
  return facilities.map((f) => f?.name).filter(Boolean);
}

function defaultBranchImage(row) {
  const text = `${row?.name || ''} ${row?.city || ''} ${row?.slug || ''}`.toLowerCase();
  if (text.includes('rong') || text.includes('island') || text.includes('beach')) {
    return MARKETING_IMAGES.villa;
  }
  if (text.includes('kampot') || text.includes('mountain') || text.includes('bokor')) {
    return MARKETING_IMAGES.spa;
  }
  if (text.includes('siem') || text.includes('angkor') || text.includes('heritage')) {
    return MARKETING_IMAGES.hero;
  }
  if (text.includes('kep') || text.includes('ave') || text.includes('restaurant')) {
    return MARKETING_IMAGES.dining;
  }
  return MARKETING_IMAGES.hero;
}

function defaultBranchAmenities(row) {
  const text = `${row?.name || ''} ${row?.city || ''} ${row?.slug || ''}`.toLowerCase();
  if (text.includes('rong') || text.includes('island')) {
    return ['Beachfront Sanctuary', 'Infinity Pool', 'Private Speedboat', 'Coral Diving'];
  }
  if (text.includes('kampot')) {
    return ['Riverside Panorama', 'Mountain View', 'Infinity Pool', 'Bokor Excursions'];
  }
  if (text.includes('siem')) {
    return ['Heritage Pavilion', 'Lotus Flower Spa', 'Saltwater Pool', 'Temple Concierge'];
  }
  if (text.includes('kep')) {
    return ['Coastal Sunset View', 'Oceanfront Dining', 'Crab Market Access', 'Infinity Pool'];
  }
  return ['Infinity Pool', 'Dedicated Butler', 'Mindful Wellness Spa', 'Gourmet Dining'];
}

function roomDisplayName(room) {
  const typeName = String(room?.room_type?.name || room?.roomType?.name || '').trim();
  const num = room?.room_number ?? room?.roomNumber;
  if (typeName && num) return `${typeName} · Room ${num}`;
  if (num) return `Room ${num}`;
  return typeName;
}

function primaryRoomImage(room) {
  const images = room?.images || [];
  const primary = images.find((img) => img.is_primary) || images[0];
  return (
    resolveStorageUrl(primary?.url) ||
    resolveStorageUrl(primary?.image_path) ||
    CATALOG_IMAGE_PLACEHOLDER
  );
}

function roomGallery(room) {
  const images = room?.images || [];
  return images
    .map((img) => resolveStorageUrl(img.url) || resolveStorageUrl(img.image_path))
    .filter(Boolean);
}

/** Branch destination card — same UI shape as resort cards. */
export function mapBranchFromApi(row) {
  if (!row) return null;

  const brand = row.brand || row.resort || {};
  const startingPrice = Number(row.price_from ?? 0);
  const startingPriceOriginal = Number(row.price_from_original ?? startingPrice);
  const startingPriceDiscountPercent = Number(row.price_from_discount_percent ?? 0);
  const rating = Number(row.rating ?? row.stars ?? 0);
  const reviewsCount = Number(row.review_count ?? row.reviews_count ?? 0);
  const facilities = facilityNames(row.facilities);
  const branchAmenities = Array.isArray(row.amenities)
    ? row.amenities.map((a) => String(a).trim()).filter(Boolean)
    : [];
  const amenities =
    branchAmenities.length > 0
      ? branchAmenities
      : facilities.length > 0
        ? facilities
        : defaultBranchAmenities(row);

  const versionTag = mediaVersionTag(row);
  const rawListCover =
    resolveStorageUrl(row.cover_image_url) ||
    resolveStorageUrl(row.cover_image) ||
    resolveStorageUrl(brand.cover_image) ||
    null;
  const listedCover = withMediaCacheBuster(rawListCover, versionTag) || rawListCover;
  const featuredImage = listedCover || defaultBranchImage(row);

  return {
    id: row.id,
    branchId: row.id,
    catalogKind: 'branch',
    detailPath: `/facilities/${row.slug || row.id}`,
    slug: row.slug,
    name: row.name,
    name_km: row.name_km || '',
    description: row.description || row.tagline || brand.tagline || brand.description || '',
    description_km: row.description_km || '',
    tagline: row.tagline || brand.tagline || row.city || '',
    tagline_km: row.tagline_km || '',
    destination: row.city || '',
    city: row.city || '',
    province: row.province || row.city || '',
    location: [row.city, row.province].filter((v, i, a) => v && a.indexOf(v) === i).join(', ') || row.address || '',
    address: row.address,
    contactPhone: row.phone || brand.central_phone || brand.phone,
    contactEmail: row.email || brand.central_email || brand.email,
    checkinTime: row.checkin_time || '14:00',
    checkoutTime: row.checkout_time || '12:00',
    featuredImage,
    logoUrl: resolveStorageUrl(brand.logo_url) || resolveStorageUrl(brand.logo),
    startingPrice,
    startingPriceOriginal,
    startingPriceDiscountPercent,
    hasStartingDiscount:
      startingPriceDiscountPercent > 0 &&
      startingPriceOriginal > 0 &&
      startingPrice < startingPriceOriginal - 0.001,
    rating,
    reviewsCount,
    badge: row.city || brand.promo_tag || null,
    amenities,
    stars: row.stars ?? 5,
    brandName: brand.brand_name || brand.name || 'Solara Resort & Spa',
    latitude: row.latitude,
    longitude: row.longitude,
    regionGroup: row.region_group || 'coastal',
    googleMapsUrl: row.google_maps_url || '',
    arrivalGuide: row.arrival_guide || '',
    arrivalGuideKm: row.arrival_guide_km || '',
    displayOrder: Number(row.display_order ?? 0),
    resortId: row.resort_id ?? brand.id,
    roomsCount: Number(row.rooms_count ?? 0),
    availableRoomsCount: Number(row.available_rooms_count ?? 0),
    hasDining: row.has_dining === true,
    diningCount: Number(row.dining_count ?? 0),
    diningShowcaseEnabled: row.dining_showcase_enabled !== false,
    diningShowcaseConfig:
      row.dining_showcase_config && typeof row.dining_showcase_config === 'object'
        ? row.dining_showcase_config
        : null,
    dining_showcase_enabled: row.dining_showcase_enabled,
    dining_showcase_config: row.dining_showcase_config ?? null,
    raw: row,
  };
}

export function mapBranchDetailFromApi(data) {
  const base = mapBranchFromApi(data);
  if (!base) return null;

  const versionTag = mediaVersionTag(data);
  const galleryFromApi = Array.isArray(data.gallery_image_urls)
  ? data.gallery_image_urls
      .map((url) => withMediaCacheBuster(resolveStorageUrl(url), versionTag))
      .filter(Boolean)
  : [];

  const rawCoverUrl = resolveStorageUrl(data.cover_image_url) || null;
  const featuredImage =
    withMediaCacheBuster(rawCoverUrl, versionTag) || rawCoverUrl || base.featuredImage;

  const rawHeroVideo =
    resolveStorageUrl(data.hero_video_url) || data.hero_video_url || null;
  const heroVideoUrl = withMediaCacheBuster(rawHeroVideo, versionTag) || rawHeroVideo;
  const heroMediaType =
    data.hero_media_type === 'video' && data.hero_video_url ? 'video' : 'image';

  const backgroundStill = withMediaCacheBuster(
    resolveStorageUrl(data.background_image_url),
    versionTag
  );
  const logoStill = withMediaCacheBuster(base.logoUrl, versionTag) || base.logoUrl;

  const gallery = [
    ...galleryFromApi,
    backgroundStill,
    featuredImage,
    logoStill,
  ].filter((url, idx, arr) => url && arr.indexOf(url) === idx);

  return {
    ...base,
    featuredImage,
    heroMediaType,
    heroVideoUrl,
    gallery,
    facilities: facilityNames(data.facilities),
  };
}

export function buildBranchFilterOptions(branches, allLabel) {
  const cities = new Set();
  branches.forEach((b) => {
    if (b.destination) cities.add(b.destination);
  });

  return [
    { value: '', label: allLabel, count: branches.length },
    ...Array.from(cities)
      .sort((a, b) => a.localeCompare(b))
      .map((city) => ({
        value: city,
        label: city,
        count: branches.filter((b) => b.destination === city).length,
      })),
  ];
}

export function mapResortFromApi(row) {
  if (!row) return null;

  const startingPrice = Number(row.price_from ?? row.starting_price ?? 0);
  const startingPriceOriginal = Number(row.price_from_original ?? startingPrice);
  const startingPriceDiscountPercent = Number(row.price_from_discount_percent ?? 0);
  const hasStartingDiscount =
    startingPriceDiscountPercent > 0 &&
    startingPriceOriginal > 0 &&
    startingPrice < startingPriceOriginal - 0.001;
  const rating = Number(row.rating ?? 0);
  const reviewsCount = Number(row.review_count ?? row.reviews_count ?? 0);

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description || row.tagline || '',
    tagline: row.tagline || row.description || '',
    destination: row.city || '',
    location: [row.city, row.country].filter(Boolean).join(', ') || row.address || '',
    address: row.address,
    contactPhone: row.phone,
    contactEmail: row.email,
    featuredImage:
      resolveStorageUrl(row.cover_image_url) ||
      resolveStorageUrl(row.cover_image) ||
      CATALOG_IMAGE_PLACEHOLDER,
    logoUrl: resolveStorageUrl(row.logo_url) || resolveStorageUrl(row.logo),
    startingPrice,
    startingPriceOriginal,
    startingPriceDiscountPercent,
    hasStartingDiscount,
    rating,
    reviewsCount,
    badge: row.promo_tag || (row.featured ? 'Featured' : null),
    amenities: facilityNames(row.facilities),
    stars: row.stars,
    resortType: row.resort_type,
    freeCancellation: row.free_cancellation,
    breakfastOptions: row.breakfast_options,
    roomsCount: Number(row.rooms_count ?? 0),
    roomTypeCount: Number(row.room_type_count ?? 0),
    availableRoomsCount: Number(row.available_rooms_count ?? 0),
    raw: row,
  };
}

/**
 * Guest gallery card shape from Laravel GalleryPhoto rows.
 * API columns: id, resort_id, path, title, caption. Category is optional if present.
 */
export function mapGalleryPhotoFromApi(row, index = 0) {
  if (!row) return null;

  const image =
    resolveStorageUrl(row.path) || resolveStorageUrl(row.url) || resolveStorageUrl(row.image);
  if (!image) return null;

  const category = String(row.category ?? row.collection ?? '').trim();
  const resortRel = row.resort && typeof row.resort === 'object' ? row.resort : null;

  return {
    id: String(row.id ?? `gallery-${index}`),
    image,
    title: String(row.title ?? '').trim(),
    title_km: row.title_km || undefined,
    caption: String(row.caption ?? '').trim(),
    caption_km: row.caption_km || undefined,
    category,
    category_km: row.category_km || undefined,
    resort: String(resortRel?.name ?? row.resort_name ?? '').trim(),
    resort_km: resortRel?.name_km || row.resort_name_km || undefined,
    tall: Number(row.id) % 5 === 0,
    resortId: row.resort_id ?? null,
    raw: row,
  };
}

export function mapResortDetailFromApi(data, galleryPhotos = []) {
  const base = mapResortFromApi(data);
  if (!base) return null;

  const galleryFromApi = (galleryPhotos || [])
    .map((p) => resolveStorageUrl(p.path))
    .filter(Boolean);

  const startingPrice = Number(data.price_from ?? base.startingPrice ?? 0);

  const gallery = [base.featuredImage, base.logoUrl, ...galleryFromApi].filter(
    (url, idx, arr) => url && arr.indexOf(url) === idx
  );

  return {
    ...base,
    startingPrice,
    gallery,
    branches: data.branches || [],
    facilities: facilityNames(data.facilities),
  };
}

/** Guest catalogue room normalizer — preserves per-room tax/service override metadata. */
export function normalizeRoom(room) {
  return mapRoomFromApi(room);
}

export function mapRoomFromApi(room) {
  if (!room) return null;

  const type = room.room_type || room.roomType || {};
  const resort = room.resort || {};
  const branch = room.branch || {};
  const listPricePerNight = Number(
    room.effective_price_per_night ??
      room.price_per_night ??
      type.base_price ??
      0
  );
  const pricePerNight = Number(
    room.discounted_price_per_night ??
      (listPricePerNight > 0 ? listPricePerNight : 0)
  );
  const discountPercent = Number(room.effective_discount_percent ?? type.discount_percent ?? 0);
  const hasDiscount =
    discountPercent > 0 &&
    listPricePerNight > 0 &&
    pricePerNight < listPricePerNight - 0.001;
  const sizeSqm = Number(type.size_sqm ?? 0);
  const maxOccupancyRaw = type.max_occupancy ?? type.maxOccupancy;
  const maxOccupancy =
    maxOccupancyRaw != null && Number(maxOccupancyRaw) > 0 ? Number(maxOccupancyRaw) : 0;
  const bedCountRaw = type.bed_count ?? type.bedCount;
  const showTotalBed =
    bedCountRaw != null && Number(bedCountRaw) > 0 ? Number(bedCountRaw) : null;

  const roomTypeId = type.id ?? room.room_type_id ?? null;
  const typeName = String(type.name || '').trim();
  const viewRaw = room.view != null ? String(room.view).trim() : '';
  const bedTypeRaw = type.bed_type != null ? String(type.bed_type).trim() : '';

  const mapped = {
    id: room.id,
    branchId: room.branch_id ?? branch.id ?? null,
    branchName: branch.name || '',
    branchName_km: branch.name_km || '',
    branchCity: branch.city || '',
    resortId: room.resort_id ?? resort.id,
    roomTypeId: roomTypeId != null ? Number(roomTypeId) : null,
    resortName: resort.name || '',
    name: roomDisplayName(room),
    roomNumber: room.room_number ?? room.roomNumber ?? '',
    type: typeName,
    description: (type.description || room.notes || '').trim(),
    featuredImage: primaryRoomImage(room),
    gallery: roomGallery(room),
    pricePerNight,
    listPricePerNight,
    discountPercent,
    tax_rate: room.tax_rate != null ? Number(room.tax_rate) : null,
    service_charge_rate: room.service_charge_rate != null ? Number(room.service_charge_rate) : null,
    hasDiscount,
    capacity: {
      adults: maxOccupancy,
      children: 0,
    },
    bedType: bedTypeRaw,
    showTotalBed,
    sizeSqm,
    view: viewRaw,
    amenities: Array.isArray(type.amenities) ? type.amenities.filter(Boolean) : [],
    /** Operational room status from PMS — not stay availability for arbitrary dates. */
    operationalStatus: room.status,
    stayAvailable: room.stay_available,
    resortSnapshot: {
      id: resort.id ?? room.resort_id,
      name: resort.name || '',
    },
    raw: room,
  };

  return mapped;
}

export function buildDestinationTiles(resorts) {
  const byCity = new Map();

  resorts.forEach((resort) => {
    const city = resort.destination || resort.location?.split(',')[0]?.trim();
    if (!city) return;

    if (!byCity.has(city)) {
      byCity.set(city, {
        name: city,
        resorts: [],
        startingPrice: Number.POSITIVE_INFINITY,
        image: resort.featuredImage,
        subtitle: '',
      });
    }

    const tile = byCity.get(city);
    tile.resorts.push(resort);
    tile.startingPrice = Math.min(tile.startingPrice, resort.startingPrice || Number.POSITIVE_INFINITY);
    if (!tile.subtitle && resort.description) {
      tile.subtitle = resort.description;
    }
    if (!tile.image && resort.featuredImage) {
      tile.image = resort.featuredImage;
    }
  });

  return Array.from(byCity.values()).map((tile) => ({
    name: tile.name,
    image: tile.image || CATALOG_IMAGE_PLACEHOLDER,
    subtitle: tile.subtitle,
    resortsCount: tile.resorts.length,
    startingPrice:
      tile.startingPrice === Number.POSITIVE_INFINITY ? 0 : tile.startingPrice,
  }));
}

export function buildCityFilterOptions(resorts, allLabel) {
  const cities = new Set();
  resorts.forEach((r) => {
    if (r.destination) cities.add(r.destination);
  });

  return [
    { value: '', label: allLabel, count: resorts.length },
    ...Array.from(cities)
      .sort((a, b) => a.localeCompare(b))
      .map((city) => ({
        value: city,
        label: city,
        count: resorts.filter((r) => r.destination === city).length,
      })),
  ];
}

export const mapSortToApi = (sort) => {
  const map = {
    recommended: 'recommended',
    'price-asc': 'price_asc',
    'price-desc': 'price_desc',
    rating: 'rating',
  };
  return map[sort] || 'recommended';
};

export function sortResortsClient(resorts, sort) {
  const list = [...resorts];
  if (sort === 'price-asc') {
    return list.sort((a, b) => a.startingPrice - b.startingPrice);
  }
  if (sort === 'price-desc') {
    return list.sort((a, b) => b.startingPrice - a.startingPrice);
  }
  if (sort === 'rating') {
    return list.sort((a, b) => b.rating - a.rating);
  }
  return list.sort((a, b) => b.reviewsCount - a.reviewsCount);
}
