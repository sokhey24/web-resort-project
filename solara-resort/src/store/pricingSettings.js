import { axiosClient } from '../services/api/axiosClient.js';

const SETTINGS_TTL_MS = 60_000;

const DEFAULT_REVIEW_POLICY = {
  room: 'staff_approval',
  dish: 'staff_approval',
};

const DEFAULTS = {
  tax_rate: 0,
  service_charge_rate: 0,
  tax_inclusive: false,
  khr_rate: 4100,
  review_policy: { ...DEFAULT_REVIEW_POLICY },
  logo_url: null,
  resort_name: null,
};

let cache = null;
let cacheFetchedAt = 0;
let inflight = null;

function normalizeModerationMode(value) {
  return value === 'auto_publish' ? 'auto_publish' : 'staff_approval';
}

function parseReviewPolicy(row) {
  const raw = row?.review_policy;
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_REVIEW_POLICY };
  }
  return {
    room: normalizeModerationMode(raw.room),
    dish: normalizeModerationMode(raw.dish),
  };
}

function mapSettingsRow(row) {
  const logo = typeof row.logo_url === 'string' ? row.logo_url.trim() : '';
  const name = typeof row.resort_name === 'string' ? row.resort_name.trim() : '';
  return {
    tax_rate: Number(row.tax_rate ?? DEFAULTS.tax_rate),
    service_charge_rate: Number(row.service_charge_rate ?? DEFAULTS.service_charge_rate),
    tax_inclusive: Boolean(row.tax_inclusive),
    khr_rate: Number(row.khr_rate ?? DEFAULTS.khr_rate),
    review_policy: parseReviewPolicy(row),
    logo_url: logo || null,
    resort_name: name || null,
  };
}

export function getPricingSettings() {
  return cache ?? DEFAULTS;
}

export function getReviewPolicy() {
  const settings = getPricingSettings();
  return settings.review_policy ?? { ...DEFAULT_REVIEW_POLICY };
}

export function getKhrRate() {
  return Number(getPricingSettings().khr_rate) || DEFAULTS.khr_rate;
}

/** Logo and name from GET /api/settings/general (General Settings). */
export function getGeneralBranding() {
  const settings = getPricingSettings();
  return {
    logoUrl: settings.logo_url || null,
    resortName: settings.resort_name || null,
  };
}

export async function ensurePricingSettings() {
  const now = Date.now();
  if (cache && now - cacheFetchedAt < SETTINGS_TTL_MS) {
    return cache;
  }
  if (inflight) {
    return inflight;
  }
  inflight = axiosClient
    .get('settings/general')
    .then((res) => {
      const row = res?.data?.data ?? res?.data ?? {};
      cache = mapSettingsRow(row);
      cacheFetchedAt = Date.now();
      return cache;
    })
    .catch(() => {
      cache = { ...DEFAULTS, review_policy: { ...DEFAULT_REVIEW_POLICY } };
      cacheFetchedAt = Date.now();
      return cache;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function invalidatePricingSettings() {
  cache = null;
  cacheFetchedAt = 0;
}