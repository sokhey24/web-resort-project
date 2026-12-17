import { resolveStorageUrl } from './media.js';

function avatarFallback(name) {
  const label = encodeURIComponent(name || 'Guest');
  return `https://ui-avatars.com/api/?name=${label}&background=d4af37&color=1a1a1a&size=128`;
}

function isUiAvatarsUrl(url) {
  return typeof url === 'string' && url.includes('ui-avatars.com');
}

function formatRelativeReviewAge(createdAt, language = 'en') {
  if (!createdAt) return null;
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;

  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const locale = language === 'km' ? 'km-KH' : 'en-US';
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  const absSec = Math.abs(diffSec);
  if (absSec < 60) return rtf.format(diffSec, 'second');

  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');

  const diffHour = Math.round(diffSec / 3600);
  if (Math.abs(diffHour) < 24) return rtf.format(diffHour, 'hour');

  const diffDay = Math.round(diffSec / 86400);
  if (Math.abs(diffDay) < 7) return rtf.format(diffDay, 'day');

  const diffWeek = Math.round(diffSec / 604800);
  if (Math.abs(diffWeek) < 5) return rtf.format(diffWeek, 'week');

  const diffMonth = Math.round(diffSec / 2592000);
  if (Math.abs(diffMonth) < 12) return rtf.format(diffMonth, 'month');

  const diffYear = Math.round(diffSec / 31536000);
  return rtf.format(diffYear, 'year');
}

function replaceWhen(template, when) {
  return String(template).replace(/\{\{when\}\}|\{when\}/g, when);
}

export function formatReviewCalendarDate(createdAt, language = 'en') {
  if (!createdAt) return null;
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;
  const locale = language === 'km' ? 'km-KH' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function metaSourceFromRow(raw) {
  const createdAt = raw.created_at || raw.createdAt || null;
  const isVerified =
    raw.is_verified === true ||
    raw.verified_diner === true ||
    raw.verified === true ||
    raw.isVerified === true;

  return {
    meta_line: raw.meta_line,
    metaLine: raw.metaLine,
    reviewed_ago: raw.reviewed_ago,
    context: raw.context,
    meta:
      typeof raw.meta === 'string' && raw.meta.trim() && (raw.guest_name != null || raw.user != null)
        ? raw.meta.trim()
        : undefined,
    created_at: createdAt,
    createdAt,
    is_verified: isVerified,
    verified_diner: isVerified,
    verified: isVerified,
    user: raw.user,
    guest_name: raw.guest_name,
  };
}

function buildReviewMetaLine(raw, { language = 'en', t } = {}) {
  const preset =
    raw.meta_line ||
    raw.metaLine ||
    [raw.reviewed_ago, raw.context].filter(Boolean).join(' · ');
  if (preset) return preset;

  const serverMeta =
    typeof raw.meta === 'string' && raw.meta.trim() && (raw.guest_name != null || raw.user != null)
      ? raw.meta.trim()
      : null;
  if (serverMeta) return serverMeta;

  const isVerified =
    raw.is_verified === true ||
    raw.verified_diner === true ||
    raw.verified === true ||
    raw.isVerified === true;

  const contextLabel = isVerified
    ? t?.('dining.reviewMetaDineIn', 'Dine-in') ??
      (language === 'km' ? 'ញ៉ាំនៅក្នុងភោជនីយដ្ឋាន' : 'Dine-in')
    : t?.('dining.reviewMetaResortGuest', 'Resort Guest') ??
      (language === 'km' ? 'ភ្ញៀវរមណីយដ្ឋាន' : 'Resort Guest');

  const relative = formatRelativeReviewAge(raw.created_at || raw.createdAt, language);
  if (!relative) return contextLabel;

  const reviewedTemplate = t?.(
    'dining.reviewMetaReviewedAgo',
    language === 'km' ? 'វាយតម្លៃ {{when}}' : 'Reviewed {{when}}'
  );
  const reviewedPrefix = replaceWhen(reviewedTemplate, relative);

  return `${reviewedPrefix} · ${contextLabel}`;
}

export function mapDishReviewFromApi(raw, { language = 'en', t } = {}) {
  if (!raw || typeof raw !== 'object') return null;

  const hasRawUser = raw.user != null && typeof raw.user === 'object';
  const hasRawGuestName = raw.guest_name != null;
  if (
    !hasRawUser &&
    !hasRawGuestName &&
    raw.guestName &&
    raw.avatar &&
    !isUiAvatarsUrl(raw.avatar)
  ) {
    const guestName = raw.guestName;
    const createdAt = raw.createdAt || raw.created_at || null;
    return {
      id: raw.id ?? `${guestName}-${createdAt ?? ''}`,
      guestName: guestName || 'Guest',
      avatar: raw.avatar,
      rating: Math.round(Number(raw.rating) || 0),
      title: raw.title?.trim() || '',
      comment: raw.comment?.trim() || '',
      createdAt,
      status: raw.status || null,
      isVerified: Boolean(raw.isVerified),
      meta: raw.meta ?? buildReviewMetaLine(metaSourceFromRow(raw), { language, t }),
      formattedDate: raw.formattedDate ?? formatReviewCalendarDate(createdAt, language),
    };
  }

  const user = raw.user || {};
  const guestName = user.name || raw.guest_name || raw.guestName || '';
  if (!guestName && raw.comment == null && raw.rating == null && raw.id == null) return null;

  const profileUrl =
    resolveStorageUrl(user.profile_image_url) || resolveStorageUrl(user.profile_image);
  const createdAt = raw.created_at || raw.createdAt || null;
  const isVerified =
    raw.is_verified === true ||
    raw.verified_diner === true ||
    raw.verified === true ||
    raw.isVerified === true;

  return {
    id: raw.id ?? `${guestName}-${createdAt ?? ''}`,
    guestName: guestName || 'Guest',
    avatar: profileUrl || avatarFallback(guestName || 'Guest'),
    rating: Math.round(Number(raw.rating) || 0),
    title: raw.title?.trim() || '',
    comment: raw.comment?.trim() || '',
    createdAt,
    status: raw.status || null,
    isVerified,
    meta: buildReviewMetaLine(metaSourceFromRow(raw), { language, t }),
    formattedDate: formatReviewCalendarDate(createdAt, language),
  };
}

export function parseDishReviewsPage(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const summaryRaw = payload?.summary && typeof payload.summary === 'object' ? payload.summary : null;

  const summary = summaryRaw
    ? {
        average_rating: Number(summaryRaw.average_rating ?? summaryRaw.averageRating) || 0,
        total_reviews: Number(summaryRaw.total_reviews ?? summaryRaw.totalReviews) || 0,
        distribution:
          summaryRaw.distribution && typeof summaryRaw.distribution === 'object'
            ? summaryRaw.distribution
            : null,
      }
    : null;

  const meta = payload?.meta && typeof payload.meta === 'object' ? payload.meta : {};
  const total = Number(meta.total) || rows.length;
  const perPage = Number(meta.per_page) || rows.length || 10;
  const currentPage = Number(meta.current_page) || 1;
  const lastPage = Number(meta.last_page) || Math.max(1, Math.ceil(total / perPage));

  const startIndex = total === 0 ? 0 : (currentPage - 1) * perPage + 1;
  const endIndex = Math.min(total, currentPage * perPage);

  return {
    rows,
    summary,
    distribution: summary?.distribution ?? null,
    pagination: {
      page: currentPage,
      perPage,
      total,
      totalPages: lastPage,
      startIndex,
      endIndex,
    },
    meta: payload,
  };
}

export function mapDishReviewsPage(payload, mapOptions = {}) {
  const parsed = parseDishReviewsPage(payload);
  return {
    ...parsed,
    rows: parsed.rows.map((row) => mapDishReviewFromApi(row, mapOptions)).filter(Boolean),
  };
}