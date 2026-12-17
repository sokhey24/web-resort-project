import { asList, paginationFrom } from "../Room/roomHelpers";

export { asList, paginationFrom };

export const PAY_PAGE_SIZE = 10;

export const PAY_STATUS = {
  ALL: "all",
  PAID: "paid",
  PENDING: "pending",
  FAILED: "failed",
  REFUNDED: "refunded",
  RECONCILIATION_NEEDED: "reconciliation_needed",
};

/** @deprecated use PAY_STATUS — kept as list for filter pills */
export const PAY_STATUSES = [
  PAY_STATUS.ALL,
  PAY_STATUS.PAID,
  PAY_STATUS.PENDING,
  PAY_STATUS.FAILED,
  PAY_STATUS.REFUNDED,
  PAY_STATUS.RECONCILIATION_NEEDED,
];

export const PAYMENT_STATUS_META = {
  paid: { label: "Paid", light: "bg-green-100 text-green-700", dark: "bg-green-900/40 text-green-400" },
  pending: { label: "Pending", light: "bg-yellow-100 text-yellow-700", dark: "bg-yellow-900/40 text-yellow-400" },
  partial: { label: "Partial", light: "bg-blue-100 text-blue-700", dark: "bg-blue-900/40 text-blue-400" },
  refunded: { label: "Refunded", light: "bg-orange-100 text-orange-700", dark: "bg-orange-900/40 text-orange-400" },
  cancelled: { label: "Cancelled", light: "bg-gray-100 text-gray-600", dark: "bg-gray-700 text-gray-400" },
  failed: { label: "Failed", light: "bg-red-100 text-red-700", dark: "bg-red-900/40 text-red-400" },
  reconciliation_needed: {
    label: "Needs Reconciliation",
    labelKm: "ការទូទាត់ត្រូវផ្ទៀងផ្ទាត់",
    color: "amber",
    light: "bg-amber-100 text-amber-800 border border-amber-300",
    dark: "bg-amber-900/30 text-amber-300 border border-amber-700",
    badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border-amber-300",
  },
};

/** Unified ledger status for badges and action menus. */
export function effectivePaymentStatus(payment) {
  if (payment?.needs_reconciliation === true) return PAY_STATUS.RECONCILIATION_NEEDED;
  const raw = String(payment?.status ?? "pending").toLowerCase();
  if (raw === PAY_STATUS.RECONCILIATION_NEEDED) return PAY_STATUS.RECONCILIATION_NEEDED;
  return payment?.status ?? "pending";
}

/** @deprecated use effectivePaymentStatus */
export const paymentDisplayStatus = effectivePaymentStatus;

export function paymentIsRefundable(payment) {
  if (!payment) return false;
  if (effectivePaymentStatus(payment) === PAY_STATUS.RECONCILIATION_NEEDED) return false;
  if (payment.needs_reconciliation === true) return false;
  return String(payment.status ?? "").toLowerCase() === PAY_STATUS.PAID;
}
export const PAY_METHODS = [
  { value: "", label: "All methods" },
  { value: "cash", label: "Cash" },
  { value: "credit_card", label: "Credit Card" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "qr_code", label: "KHQR / QR" },
  { value: "online", label: "Online" },
];

export function fmtAmt(v) {
  return `$${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function methodLabel(value) {
  if (!value) return "—";
  const found = PAY_METHODS.find((m) => m.value === value);
  if (found?.label) return found.label;
  return String(value).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function bookingRoomLabel(booking) {
  if (!booking) return null;
  if (booking.room_number) return String(booking.room_number);
  const rooms = booking.rooms;
  if (!Array.isArray(rooms) || rooms.length === 0) return null;
  const label = rooms.map((r) => r.room_number).filter(Boolean).join(", ");
  return label || null;
}

export function roomSummary(payment) {
  const label = bookingRoomLabel(payment?.reference);
  return label ?? "—";
}

export function bookingCode(payment) {
  return payment?.reference?.booking_code ?? (payment?.reference?.booking_id ? `BK-${payment.reference.booking_id}` : "—");
}

export function orderCode(payment) {
  return payment?.reference?.order_code ?? "—";
}

export function tableSummary(payment) {
  return payment?.reference?.table?.table_number ?? "—";
}

export function venueName(payment) {
  if (payment?.source === "restaurant") {
    return payment?.reference?.restaurant?.name ?? "—";
  }
  return payment?.reference?.resort?.name ?? "—";
}

export function sourceLabel(payment) {
  return payment?.source === "restaurant" ? "Restaurant" : "Resort";
}

export function buildPaymentQuery({
  page, perPage, search, status, method, resortId, branchId, bookingId, filter, source, sortBy, sortDir,
}) {
  const params = new URLSearchParams();
  params.set("page", String(page || 1));
  params.set("per_page", String(perPage || PAY_PAGE_SIZE));
  if (source) params.set("source", source);
  if (search) params.set("search", search);
  if (status && status !== "all") params.set("status", status);
  if (method) params.set("payment_method", method);
  if (resortId) params.set("resort_id", String(resortId));
  if (branchId) params.set("branch_id", String(branchId));
  if (bookingId) params.set("booking_id", String(bookingId));
  if (filter?.date) params.set("date", filter.date);
  if (filter?.month) params.set("month", String(filter.month));
  if (filter?.year) params.set("year", String(filter.year));
  if (sortBy) params.set("sort_by", sortBy);
  if (sortBy && sortDir) params.set("sort_dir", sortDir);
  return params.toString();
}
