import { KHR_RATE } from './currency.js';
import { resolveResortFeaturedImage, resolveRoomFeaturedImage } from './media.js';

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function formatDate(value) {
  if (!value) return '';
  if (typeof value === 'string' && value.length >= 10) {
    return value.slice(0, 10);
  }
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

export function roomLabel(room) {
  if (!room) return '—';
  const typeName = room.room_type?.name || room.roomType?.name || 'Room';
  const number = room.room_number || room.roomNumber;
  return number ? `${typeName} · ${number}` : typeName;
}

/** Room category from catalog-mapped or raw API room objects. */
export function catalogRoomTypeName(room) {
  if (!room) return '';
  const mapped = String(room.type || '').trim();
  const nested =
    room.room_type?.name ||
    room.roomType?.name ||
    room.raw?.room_type?.name ||
    room.raw?.roomType?.name ||
    '';
  if (nested) return String(nested).trim();
  if (mapped && mapped !== 'Room') return mapped;
  return mapped;
}

export function quoteLineRoomTypeName(line) {
  if (!line) return '';
  const value = line.room_type ?? line.roomType?.name ?? line.room_type_name;
  return value ? String(value).trim() : '';
}

function isPlaceholderRoomType(value) {
  const label = String(value || '').trim();
  return !label || label.toLowerCase() === 'room';
}

/**
 * Display priority: quote line (authoritative), then draft selection, then catalog fields.
 * Generic "Room" placeholders are ignored so badges can stay hidden when unknown.
 */
export function resolveDisplayRoomType(selection, quoteLine) {
  const fromQuote = quoteLineRoomTypeName(quoteLine);
  if (fromQuote) return fromQuote;

  const fromSelection = String(selection?.type || '').trim();
  if (!isPlaceholderRoomType(fromSelection)) return fromSelection;

  const fromCatalog = catalogRoomTypeName(selection);
  if (!isPlaceholderRoomType(fromCatalog)) return fromCatalog;

  return '';
}

export function formatRoomTypeAndNumber({
  roomType,
  roomNumber,
  roomName,
  fallbackLabel = 'Room',
}) {
  const type = String(roomType || '').trim();
  const number = String(roomNumber || '').trim();
  if (type && number) return `${type} · ${number}`;
  if (type) return type;
  if (number) return number;
  if (roomName) return String(roomName).trim();
  return fallbackLabel;
}

/** Branch / sanctuary label for cart and listings (quote → selection → draft fallback). */
export function resolveCartRoomBranchName(selection, quoteLine, fallbackBranchName = '') {
  const fromQuote =
    quoteLine?.branch_name ??
    quoteLine?.branch?.name ??
    quoteLine?.branchName ??
    '';
  if (String(fromQuote).trim()) return String(fromQuote).trim();

  const fromSelection =
    selection?.branchName ??
    selection?.raw?.branch?.name ??
    selection?.raw?.branch_name ??
    '';
  if (String(fromSelection).trim()) return String(fromSelection).trim();

  return String(fallbackBranchName || '').trim();
}

/** Cart title under the room-type badge — avoids repeating the type from `room.name`. */
export function cartRoomSecondaryLabel(selection, quoteLine, roomTypeLabel) {
  const number = String(quoteLine?.room_number ?? quoteLine?.roomNumber ?? '').trim();
  if (roomTypeLabel && number) return number;

  const name = String(selection?.name || '').trim();
  if (!name) return selection?.resortName || '';

  if (!roomTypeLabel) return name;

  const prefix = `${roomTypeLabel} · `;
  if (name.toLowerCase().startsWith(prefix.toLowerCase())) {
    return name.slice(prefix.length).trim() || name;
  }
  const typeLower = roomTypeLabel.toLowerCase();
  if (name.toLowerCase().startsWith(typeLower)) {
    const rest = name.slice(roomTypeLabel.length).replace(/^[\s·\-–—]+/, '').trim();
    return rest || name;
  }
  return name;
}

function mapRoomsFromBooking(booking) {
  const rooms = Array.isArray(booking?.rooms) ? booking.rooms : [];
  return rooms.map((room) => ({
    id: room.id,
    label: roomLabel(room),
    roomNumber: room.room_number || room.roomNumber || '',
    image: resolveRoomFeaturedImage(room),
  }));
}

export function mapQuoteToSummary(quote, currency = 'USD') {
  if (!quote) return null;

  // Every figure below is the server's (PricingService, integer cents). The guest site
  // only displays them: no nights x rate, no discount maths, no tax maths.
  const roomLines = Array.isArray(quote.rooms) ? quote.rooms : [];
  const totalUsd = Number(quote.total ?? 0);

  return {
    nights: quote.nights,
    roomStayTotal: Number(quote.subtotal ?? 0),
    roomLines,
    taxRate: Number(
      quote.effective_tax_rate ?? quote.tax_rate ?? quote.breakdown?.vat_rate ?? 0
    ),
    serviceChargeRate: Number(
      quote.effective_service_charge_rate ??
        quote.service_charge_rate ??
        quote.breakdown?.service_charge_rate ??
        0
    ),
    totalCents: quote.total_cents ?? null,
    breakdown: quote.breakdown ?? null,
    subtotal: Number(quote.subtotal ?? 0),
    discount: Number(quote.discount ?? 0),
    roomDiscount: Number(quote.room_discount_total ?? 0),
    couponDiscount: Number(quote.coupon_discount ?? 0),
    couponCode: quote.coupon_code || null,
    discountedSubtotal: Number(quote.discounted_subtotal ?? 0),
    tax: Number(quote.tax ?? 0),
    serviceCharge: Number(quote.service_charge ?? 0),
    total: totalUsd,
    totalKHR: quote.total_khr != null ? Number(quote.total_khr) : null,
    currency: quote.currency || currency,
    resortId: quote.resort_id,
    branchId: quote.branch_id ?? null,
    raw: quote,
  };
}

/** Whether the API row is awaiting staff assignment after a late or blocked settlement. */
export function bookingIsReconciling(raw) {
  if (!raw) return false;
  return Boolean(
    raw.needs_reconciliation || raw.payment_status === 'reconciliation_needed'
  );
}

export function mapBookingFromApi(booking) {
  if (!booking) return null;

  const isReconciling = bookingIsReconciling(booking);

  const roomList = mapRoomsFromBooking(booking);
  const room = booking.rooms?.[0];
  const roomName =
    roomList.length > 1
      ? roomList.map((r) => r.label).join(', ')
      : roomList[0]?.label || roomLabel(room);
  const total = Number(booking.total_amount ?? 0);
  const subtotal = Number(booking.subtotal ?? 0);
  const discount = Number(booking.discount ?? 0);
  const roomDiscount = Number(booking.room_discount_total ?? 0);
  const couponDiscount = Math.max(0, roundMoney(discount - roomDiscount));
  const depositAmount = Number(booking.deposit_amount ?? 0);
  let balanceDue = booking.balance_due;
  if (balanceDue == null || balanceDue === '') {
    balanceDue = total;
  } else {
    balanceDue = Number(balanceDue);
  }
  if (
    total > BOOKING_BALANCE_EPSILON &&
    balanceDue <= BOOKING_BALANCE_EPSILON &&
    depositAmount <= BOOKING_BALANCE_EPSILON &&
    booking.status === 'pending'
  ) {
    balanceDue = total;
  }

  const guestInfo = parseGuestInfo(booking.special_requests);
  const branchEntity = booking.branch || room?.branch || null;
  const branchName = branchEntity?.name || booking.branch_name || '';
  const branchLocation = branchEntity
    ? [branchEntity.city, branchEntity.province].filter((v, i, a) => v && a.indexOf(v) === i).join(', ')
    : '';
  const brandName = booking.resort?.brand_name || booking.resort?.name || 'Solara Resort & Spa';
  const confirmationCode = booking.booking_code || `BK-${booking.id}`;

  return {
    id: confirmationCode,
    confirmationCode,
    apiId: booking.id,
    resortId: booking.resort_id,
    branchId: booking.branch_id || booking.branch?.id || null,
    branchName,
    branchLocation,
    brandName,
    resortName: branchName ? `${brandName} — ${branchName}` : brandName,
    roomId: room?.id,
    roomNumber: roomList[0]?.roomNumber || room?.room_number || '',
    roomName,
    rooms: roomList,
    roomImage:
      roomList[0]?.image ||
      resolveRoomFeaturedImage(room) ||
      resolveResortFeaturedImage(booking.resort) ||
      null,
    checkIn: formatDate(booking.check_in),
    checkOut: formatDate(booking.check_out),
    nights: booking.nights,
    guests: {
      adults: booking.adults ?? 1,
      children: booking.children ?? 0,
      rooms: booking.rooms?.length ?? 1,
    },
    status: booking.status,
    isReconciling,
    needsReconciliation: isReconciling,
    paymentStatus: isReconciling
      ? 'reconciliation_needed'
      : balanceDue > BOOKING_BALANCE_EPSILON && booking.payment_status === 'paid'
        ? 'unpaid'
        : booking.payment_status,
    hasVerifiedPayment: booking.has_verified_payment === true,
    checkoutHoldActive: booking.checkout_hold_active ?? false,
    checkoutHoldExpired: booking.checkout_hold_expired ?? false,
    holdExpiresAt: booking.hold_expires_at || null,
    balanceDue,
    guestInfo,
    pricing: {
      subtotal,
      nightsTotal: subtotal,
      discount,
      roomDiscount,
      couponDiscount,
      discountedSubtotal: Math.max(0, roundMoney(subtotal - discount)),
      tax: Number(booking.tax_amount ?? 0),
      serviceFee: Number(booking.service_charge_amount ?? 0),
      totalUSD: total,
      totalKHR: Math.round(total * KHR_RATE),
    },
    reviewEligibility: booking.review_eligibility ?? { can_review: false, rooms: [] },
    raw: booking,
  };
}

/** Matches Laravel `Booking::getPaymentStatusAttribute()` balance threshold. */
export const BOOKING_BALANCE_EPSILON = 0.009;

const NON_PAYABLE_BOOKING_STATUSES = new Set(['cancelled', 'completed']);

/** True when the guest still owes a balance and may use the KHQR payment flow. */
export function bookingNeedsPayment(booking) {
  if (!booking || booking.apiId == null) return false;
  if (NON_PAYABLE_BOOKING_STATUSES.has(booking.status)) return false;
  if (booking.checkoutHoldExpired) return false;

  const total = Number(booking.pricing?.totalUSD ?? booking.raw?.total_amount ?? 0);
  const deposit = Number(booking.raw?.deposit_amount ?? 0);
  let balance =
    booking.balanceDue == null || booking.balanceDue === ''
      ? total
      : Number(booking.balanceDue);
  if (
    booking.status === 'pending' &&
    total > BOOKING_BALANCE_EPSILON &&
    balance <= BOOKING_BALANCE_EPSILON &&
    deposit <= BOOKING_BALANCE_EPSILON
  ) {
    balance = total;
  }
  if (!Number.isFinite(balance) || balance <= BOOKING_BALANCE_EPSILON) return false;

  const paymentStatus = String(booking.paymentStatus ?? '').toLowerCase();
  if (paymentStatus === 'paid' && balance > BOOKING_BALANCE_EPSILON) return true;

  if (paymentStatus === 'paid') return false;

  return true;
}

function parseGuestInfo(specialRequests) {
  const text = specialRequests || '';
  const lines = text.split('\n').map((l) => l.trim());
  const pick = (prefix) => {
    const line = lines.find((l) => l.toLowerCase().startsWith(prefix.toLowerCase()));
    return line ? line.slice(prefix.length).trim() : '';
  };

  const guestLine = pick('Guest:');
  const parts = guestLine.split(/\s+/);
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ') || '';

  const freeform = lines
    .filter(
      (l) =>
        l &&
        !/^guest:/i.test(l) &&
        !/^email:/i.test(l) &&
        !/^phone:/i.test(l) &&
        !/^estimated arrival:/i.test(l)
    )
    .join('\n');

  return {
    firstName,
    lastName,
    email: pick('Email:'),
    phone: pick('Phone:'),
    arrivalTime: pick('Estimated arrival:'),
    specialRequests: freeform,
  };
}

export function buildSpecialRequests({ firstName, lastName, email, phone, arrivalTime, specialRequests }) {
  return [
    `Guest: ${firstName} ${lastName}`.trim(),
    `Email: ${email}`,
    `Phone: ${phone}`,
    `Estimated arrival: ${arrivalTime}`,
    specialRequests || '',
  ]
    .filter(Boolean)
    .join('\n');
}

export const DEFAULT_RESORT_ARRIVAL_TIME = '14:00';
export const DEFAULT_RESORT_CHECK_OUT_TIME = '12:00';

/** Normalize HH:mm or HH:mm:ss to HH:mm for resort stay payloads. */
export function normalizeResortClockTime(time, fallback = DEFAULT_RESORT_ARRIVAL_TIME) {
  if (!time) return fallback;
  const parts = String(time).trim().split(':');
  const h = Math.min(23, Math.max(0, parseInt(parts[0], 10) || 0));
  const m = Math.min(59, Math.max(0, parseInt(parts[1], 10) || 0));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Combine a calendar date with a resort clock time (naive `YYYY-MM-DD HH:mm:ss` for the API).
 */
export const stayDateTime = (dateStr, timeStr = DEFAULT_RESORT_ARRIVAL_TIME) => {
  if (!dateStr) return null;
  const cleanDate = String(dateStr).split('T')[0].split(' ')[0];
  const cleanTime = normalizeResortClockTime(timeStr, DEFAULT_RESORT_ARRIVAL_TIME);
  return `${cleanDate} ${cleanTime}:00`;
};

/**
 * Combine stay dates with arrival / standard checkout clock times (Asia/Phnom_Penh).
 */
export function buildResortStayDatetimes({
  checkIn,
  checkOut,
  arrivalTime,
  estimatedArrival,
  checkOutTime = DEFAULT_RESORT_CHECK_OUT_TIME,
}) {
  const arrival = estimatedArrival || arrivalTime;
  return {
    check_in: stayDateTime(checkIn, arrival),
    check_out: stayDateTime(checkOut, checkOutTime),
  };
}

/** Ensure customer booking POST carries full check-in / check-out datetimes (keeps times intact). */
export function mapCustomerBookingPayload(payload, bookingDraft = {}) {
  const arrival =
    bookingDraft.estimatedArrival ||
    payload.estimatedArrival ||
    payload.arrivalTime ||
    DEFAULT_RESORT_ARRIVAL_TIME;
  return {
    ...payload,
    check_in:
      payload.check_in || stayDateTime(bookingDraft.checkIn ?? payload.checkIn, arrival),
    check_out:
      payload.check_out ||
      stayDateTime(bookingDraft.checkOut ?? payload.checkOut, DEFAULT_RESORT_CHECK_OUT_TIME),
  };
}

/** Apply authoritative check-in / check-out datetimes to a booking or quote payload. */
export function withResortStayDatetimes(payload, stayOptions = {}) {
  const { check_in, check_out } = buildResortStayDatetimes({
    checkIn: payload.check_in ?? stayOptions.checkIn,
    checkOut: payload.check_out ?? stayOptions.checkOut,
    arrivalTime: stayOptions.arrivalTime,
    estimatedArrival: stayOptions.estimatedArrival,
    checkOutTime: stayOptions.checkOutTime,
  });
  return { ...payload, check_in, check_out };
}
