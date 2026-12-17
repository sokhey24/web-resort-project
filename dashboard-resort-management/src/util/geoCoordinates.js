import { request } from "./request";

const SIX_DP = 1e6;

const COORD_NUM = "(-?\\d+(?:\\.\\d+)?)";

export function roundCoordinate(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * SIX_DP) / SIX_DP;
}

/** If latitude/longitude appear swapped, correct to [lat, lng]. */
export function repairSwappedLatLng(latitude, longitude) {
  let lat = Number(latitude);
  let lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { latitude: lat, longitude: lng, swapped: false };
  }
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    return { latitude: lng, longitude: lat, swapped: true };
  }
  return { latitude: lat, longitude: lng, swapped: false };
}

export function clampLatitude(latitude) {
  const lat = roundCoordinate(latitude);
  if (lat == null) return null;
  return Math.max(-90, Math.min(90, lat));
}

export function clampLongitude(longitude) {
  const lng = roundCoordinate(longitude);
  if (lng == null) return null;
  return Math.max(-180, Math.min(180, lng));
}

export function normalizeLatLngPair(latitude, longitude) {
  const repaired = repairSwappedLatLng(latitude, longitude);
  return {
    latitude: clampLatitude(repaired.latitude),
    longitude: clampLongitude(repaired.longitude),
    swapped: repaired.swapped,
  };
}

export function validateLatitude(value) {
  if (value === "" || value == null) return { ok: true, value: null };
  const lat = Number(value);
  if (!Number.isFinite(lat)) return { ok: false, message: "Latitude must be a valid number." };
  if (lat < -90 || lat > 90) {
    return { ok: false, message: "Latitude must be between -90 and 90." };
  }
  return { ok: true, value: roundCoordinate(lat) };
}

/** Normalize branch record for the form: swap if needed; keep out-of-range values so the user can correct them. */
export function coordsFromBranchRecord(latitude, longitude) {
  const rawLat = latitude ?? "";
  const rawLng = longitude ?? "";
  if (rawLat === "" && rawLng === "") {
    return { latitude: "", longitude: "" };
  }
  const { latitude: lat, longitude: lng } = repairSwappedLatLng(rawLat, rawLng);
  const roundedLat = lat != null ? roundCoordinate(lat) : rawLat;
  const roundedLng = lng != null ? roundCoordinate(lng) : rawLng;
  return {
    latitude:
      roundedLat !== "" && roundedLat != null && (roundedLat < -90 || roundedLat > 90)
        ? rawLat
        : roundedLat,
    longitude:
      roundedLng !== "" && roundedLng != null && (roundedLng < -180 || roundedLng > 180)
        ? rawLng
        : roundedLng,
  };
}

export function validateLongitude(value) {
  if (value === "" || value == null) return { ok: true, value: null };
  const lng = Number(value);
  if (!Number.isFinite(lng)) return { ok: false, message: "Longitude must be a valid number." };
  if (lng < -180 || lng > 180) {
    return {
      ok: false,
      message: "Longitude must be between -180 and 180 (e.g. 104.928 for Cambodia).",
    };
  }
  return { ok: true, value: roundCoordinate(lng) };
}

function matchCoordPair(url, pattern) {
  const m = url.match(pattern);
  if (!m) return null;
  const latitude = parseFloat(m[1]);
  const longitude = parseFloat(m[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

/** Extract latitude/longitude from common Google Maps share URLs. */
export function extractCoordsFromGoogleUrl(url) {
  if (!url || typeof url !== "string") return null;

  return (
    matchCoordPair(url, new RegExp(`@${COORD_NUM},${COORD_NUM}`)) ||
    matchCoordPair(url, new RegExp(`[?&](?:q|query|destination)=${COORD_NUM},${COORD_NUM}`)) ||
    matchCoordPair(url, new RegExp(`[?&]ll=${COORD_NUM},${COORD_NUM}`)) ||
    matchCoordPair(url, new RegExp(`!3d${COORD_NUM}!4d${COORD_NUM}`)) ||
    matchCoordPair(url, new RegExp(`\\/place\\/[^/]+\\/${COORD_NUM},${COORD_NUM}`)) ||
    null
  );
}

/** Try local regex, then backend redirect resolver for short Google Maps links. */
export async function parseAndResolveGoogleUrl(url) {
  if (!url) return null;

  const trimmed = url.trim();
  const localMatch = extractCoordsFromGoogleUrl(trimmed);
  if (localMatch) return localMatch;

  const isShortMapsLink =
    trimmed.includes("maps.app.goo.gl") ||
    trimmed.includes("goo.gl/maps") ||
    /goo\.gl\/[a-zA-Z0-9]+/.test(trimmed);

  if (!isShortMapsLink || trimmed.length < 22) return null;

  try {
    const res = await request("admin/branches/resolve-geo-url", "post", { url: trimmed });
    if (res?.coordinates) {
      return res.coordinates;
    }
    if (res?.final_url) {
      return extractCoordsFromGoogleUrl(res.final_url);
    }
  } catch (err) {
    console.warn("Failed to resolve short Google URL:", err);
  }

  return null;
}

/** @alias extractCoordsFromGoogleUrl */
export const parseGoogleMapsUrl = extractCoordsFromGoogleUrl;
