import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { request } from "../../util/request";

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.tz.setDefault("Asia/Phnom_Penh");

export const formatResortDate = (date) => {
  if (!date) return "—";
  return dayjs(date).tz("Asia/Phnom_Penh").format("DD MMM YYYY");
};

export const DEFAULT_CHECK_IN_TIME = "14:00"; // Standard 2:00 PM check-in
export const DEFAULT_CHECK_OUT_TIME = "12:00"; // Standard 12:00 PM check-out
export const DEFAULT_BOOKING_TIME = "00:00";

export const normalizeTimeValue = (time, defaultTime = DEFAULT_CHECK_IN_TIME) => {
  if (!time) return defaultTime;
  const trimmed = String(time).trim();
  return trimmed.length === 5 ? trimmed : defaultTime;
};

export function stayDateOnly(dateStr) {
  if (!dateStr) return "";
  return String(dateStr).slice(0, 10);
}

export function combineDateAndTime(dateStr, timeStr, defaultTime = DEFAULT_CHECK_IN_TIME) {
  if (!dateStr) return null;
  return `${stayDateOnly(dateStr)}T${normalizeTimeValue(timeStr, defaultTime)}:00`;
}

export function stayRangeMs(checkInDate, checkInTime, checkOutDate, checkOutTime) {
  const start = combineDateAndTime(checkInDate, checkInTime, DEFAULT_CHECK_IN_TIME);
  const end = combineDateAndTime(checkOutDate, checkOutTime, DEFAULT_CHECK_OUT_TIME);
  if (!start || !end) return 0;
  return new Date(end).getTime() - new Date(start).getTime();
}

export const BOOKING_NEXT_STATUSES = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["checked_in", "cancelled"],
  checked_in: ["checked_out", "cancelled"],
  checked_out: ["completed"],
  cancelled: [],
  completed: [],
};

export const formatBookingStatus = (s) =>
  !s ? "Pending" : s.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Payload for POST admin/bookings/quote (PricingService). */
export function buildBookingQuotePayload({
  branchId,
  roomIds,
  checkIn,
  checkOut,
  adults = 1,
  children = 0,
}) {
  const ids = Array.isArray(roomIds) ? roomIds.filter(Boolean) : [];
  return {
    branch_id: branchId,
    room_ids: ids,
    check_in: stayDateOnly(checkIn),
    check_out: stayDateOnly(checkOut),
    adults,
    children,
  };
}

export function fetchBookingQuote(payload) {
  return request("admin/bookings/quote", "post", payload);
}
