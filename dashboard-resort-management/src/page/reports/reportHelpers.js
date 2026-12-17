import dayjs from "dayjs";
import config from "../../util/config";
import { getToken } from "../../util/auth";

export const REPORT_TYPES = [
  { value: "bookings", label: "Bookings" },
  { value: "revenue", label: "Revenue" },
  { value: "rooms", label: "Rooms" },
  { value: "guests", label: "Guests" },
];

export const DATE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "this_week", label: "This Week" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "this_year", label: "This Year" },
  { key: "custom", label: "Custom" },
];

export function presetToRange(key) {
  const today = dayjs().startOf("day");
  switch (key) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = today.subtract(1, "day");
      return { from: y, to: y };
    }
    case "this_week":
      return { from: today.startOf("week"), to: today };
    case "this_month":
      return { from: today.startOf("month"), to: today };
    case "last_month": {
      const start = today.subtract(1, "month").startOf("month");
      const end = start.endOf("month");
      return { from: start, to: end };
    }
    case "this_year":
      return { from: today.startOf("year"), to: today };
    default:
      return { from: today.startOf("month"), to: today };
  }
}

export function buildReportQuery(filters) {
  const p = new URLSearchParams();
  if (filters.dateFrom) p.set("date_from", filters.dateFrom);
  if (filters.dateTo) p.set("date_to", filters.dateTo);
  if (filters.resortId && String(filters.resortId) !== "all") {
    p.set("resort_id", String(filters.resortId));
  }
  if (filters.branchId && String(filters.branchId) !== "all") {
    p.set("branch_id", String(filters.branchId));
  }
  if (filters.page) p.set("page", String(filters.page));
  if (filters.perPage) p.set("per_page", String(filters.perPage));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function fmtMoney(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n}%`;
}

function buildExportQuery(filters, format, search) {
  const p = new URLSearchParams();
  if (filters.dateFrom) p.set("date_from", filters.dateFrom);
  if (filters.dateTo) p.set("date_to", filters.dateTo);
  if (filters.resortId && String(filters.resortId) !== "all") {
    p.set("resort_id", String(filters.resortId));
  }
  if (filters.branchId && String(filters.branchId) !== "all") {
    p.set("branch_id", String(filters.branchId));
  }
  if (format) p.set("format", format);
  if (search) p.set("search", search);
  const s = p.toString();
  return s ? `?${s}` : "";
}

function fallbackReportFilename(filters, format) {
  const from = filters.dateFrom || "all";
  const to = filters.dateTo || "all";
  return `resort-report-${from}-to-${to}.${format}`;
}

function filenameFromDisposition(header, fallback) {
  if (!header) return fallback;
  const utf8Match = header.match(/filename\*=UTF-8''([^;\s]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }
  const quoted = header.match(/filename="([^"]+)"/i);
  if (quoted?.[1]) return quoted[1];
  const plain = header.match(/filename=([^;\s]+)/i);
  if (plain?.[1]) return plain[1].replace(/"/g, "");
  return fallback;
}

async function parseExportError(res) {
  const body = await res.json().catch(() => null);
  if (body?.message && typeof body.message === "string") {
    return body.message;
  }
  if (res.status === 403) {
    return "You do not have permission to export this report.";
  }
  if (res.status === 422) {
    return "Invalid export filters. Please adjust your date or branch selection.";
  }
  if (res.status === 429) {
    return "Too many export requests. Please wait a moment and try again.";
  }
  return `Export failed (${res.status})`;
}

/**
 * @param {{ filters: object, format?: 'xlsx'|'csv', search?: string|null }} opts
 */
export async function downloadReportExport({ filters, format = "xlsx", search } = {}) {
  const token = getToken();
  const qs = buildExportQuery(filters, format, search);
  const url = `${config.base_url}admin/reports/export${qs}`;
  const accept =
    format === "xlsx"
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "text/csv";

  const res = await fetch(url, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      Accept: accept,
    },
  });

  if (!res.ok) {
    throw new Error(await parseExportError(res));
  }

  const fallback = fallbackReportFilename(filters, format);
  const filename = filenameFromDisposition(res.headers.get("content-disposition"), fallback);
  let objectUrl;

  try {
    const blob = await res.blob();
    objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/** @deprecated Use downloadReportExport({ filters, format: 'csv' }) */
export function downloadReportCsv(filters, token) {
  return downloadReportExport({ filters, format: "csv" });
}

export function statusPieData(byStatus) {
  if (!byStatus || typeof byStatus !== "object") return [];
  const colors = {
    pending: "#faad14",
    confirmed: "#1677ff",
    checked_in: "#52c41a",
    checked_out: "#13c2c2",
    cancelled: "#ff4d4f",
    completed: "#722ed1",
  };
  return Object.entries(byStatus)
    .filter(([, count]) => Number(count) > 0)
    .map(([status, count]) => ({
      name: status.replace(/_/g, " "),
      value: Number(count),
      fill: colors[status] || "#829AB1",
    }));
}

export function roomStatusPie(byStatus) {
  if (!byStatus) return [];
  const colors = {
    available: "#52c41a",
    occupied: "#1677ff",
    reserved: "#faad14",
    maintenance: "#ff7875",
  };
  return Object.entries(byStatus)
    .filter(([, count]) => Number(count) > 0)
    .map(([status, count]) => ({
      name: status.replace(/_/g, " "),
      value: Number(count),
      fill: colors[status] || "#829AB1",
    }));
}
