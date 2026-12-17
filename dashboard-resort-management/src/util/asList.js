/** Normalize Laravel paginated or wrapped API responses to a strict array. */
export function extractRowData(res) {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.data)) return res.data;
  if (Array.isArray(res.data?.data)) return res.data.data;
  if (Array.isArray(res.items)) return res.items;
  if (Array.isArray(res.records)) return res.records;
  return [];
}

/** Alias used by KPI drill-down and legacy call sites. */
export const safeExtractArray = extractRowData;

/** @deprecated Prefer extractRowData — kept as alias for existing imports. */
export function asList(res) {
  return extractRowData(res);
}