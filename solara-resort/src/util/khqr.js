export function secondsUntil(iso) {
  if (!iso) return 300;
  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return 300;
  return Math.max(0, Math.floor((end - Date.now()) / 1000));
}

export function formatCountdown(totalSeconds) {
  const remaining = Math.max(0, Number(totalSeconds) || 0);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Normalise KHQR initiate / payment-show payloads (same fields as dashboard KhqrPaymentModal).
 * Supports nested `khqr` and Payment_process-style `md5` alias.
 */
export function normalizeKhqrPayment(raw) {
  if (!raw) return null;
  const nested = raw.khqr && typeof raw.khqr === 'object' ? raw.khqr : {};
  const khqrMd5 = raw.khqr_md5 ?? nested.md5 ?? raw.md5 ?? null;
  const qrPayload = raw.qr_payload ?? nested.qr_payload ?? nested.qr ?? null;
  const expiresAt = raw.expires_at ?? nested.expires_at ?? null;
  const holdExpiresAt = raw.hold_expires_at ?? null;

  return {
    id: raw.id,
    paymentId: raw.payment_id,
    amount: Number(raw.amount ?? 0),
    currency: (raw.currency || nested.currency || 'USD').toUpperCase(),
    status: raw.status,
    khqrMd5: khqrMd5 ? String(khqrMd5).toLowerCase() : null,
    qrPayload,
    qrSvg: raw.qr_svg,
    expiresAt,
    holdExpiresAt,
    secondsRemaining: raw.seconds_remaining ?? secondsUntil(holdExpiresAt || expiresAt),
    bookingId: raw.booking_id,
  };
}

/** Settlement label aligned with dashboard `fmtAmt`. */
export function formatKhqrAmount(amount, currency = 'USD') {
  const n = Number(amount) || 0;
  if (String(currency).toUpperCase() === 'KHR') {
    return `៛${Math.round(n).toLocaleString()}`;
  }
  return `$${n.toFixed(2)}`;
}

const SVG_TAG_ALLOWLIST = new Set([
  'svg',
  'path',
  'rect',
  'circle',
  'polygon',
  'polyline',
  'line',
  'g',
  'defs',
  'clippath',
]);

function isAllowedSvgTag(el) {
  return SVG_TAG_ALLOWLIST.has(String(el.localName || '').toLowerCase());
}

function stripUnsafeSvgAttributes(el) {
  const attrs = [...el.attributes];
  for (const attr of attrs) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on')) {
      el.removeAttribute(attr.name);
      continue;
    }
    if (name === 'href' || name === 'xlink:href') {
      el.removeAttribute(attr.name);
    }
  }
}

function pruneDisallowedSvgNodes(root) {
  const disallowed = [];
  root.querySelectorAll('*').forEach((el) => {
    if (!isAllowedSvgTag(el)) {
      disallowed.push(el);
    }
  });
  disallowed.forEach((el) => el.remove());
}

function sanitizeSvgElement(svgElement) {
  docRemoveScripts(svgElement);
  pruneDisallowedSvgNodes(svgElement);
  const nodes = [svgElement, ...svgElement.querySelectorAll('*')];
  nodes.forEach((el) => {
    if (!isAllowedSvgTag(el)) {
      el.remove();
      return;
    }
    stripUnsafeSvgAttributes(el);
  });
}

function docRemoveScripts(root) {
  root.querySelectorAll('script').forEach((s) => s.remove());
}

function renderPayloadFallback(host, payload) {
  if (!host) return;
  const para = document.createElement('p');
  para.className = 'text-[10px] font-mono break-all text-text dark:text-stone-200 p-2';
  para.textContent = String(payload);
  host.replaceChildren(para);
}

/** @internal Exported for regression tests — mounts a sanitized KHQR SVG into a DOM host. */
export function mountKhqrSvgSafely(host, svgString) {
  if (!host || typeof svgString !== 'string' || !svgString.includes('<svg')) {
    return false;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    return false;
  }

  doc
    .querySelectorAll('script, foreignobject, iframe, style, use, image')
    .forEach((el) => el.remove());

  const svgElement = doc.querySelector('svg');
  if (!svgElement) {
    return false;
  }

  sanitizeSvgElement(svgElement);

  if (!isAllowedSvgTag(svgElement)) {
    return false;
  }

  const adopted = document.importNode(svgElement, true);
  adopted.setAttribute('width', '220');
  adopted.setAttribute('height', '220');
  adopted.setAttribute('class', 'w-full h-full object-contain pointer-events-none');
  host.replaceChildren(adopted);
  return true;
}

/**
 * @param {HTMLElement|null} host
 * @param {object|null} payment
 * @param {{ emptyLabel?: string }} [options]
 */
export function mountKhqrQr(host, payment, options = {}) {
  if (!host || !payment) return;
  const emptyLabel =
    typeof options.emptyLabel === 'string' && options.emptyLabel.trim()
      ? options.emptyLabel.trim()
      : '';
  const svg = payment.qrSvg;
  const payload = payment.qrPayload;

  if (svg && typeof svg === 'string' && svg.includes('<svg')) {
    if (!mountKhqrSvgSafely(host, svg) && payload) {
      renderPayloadFallback(host, payload);
    }
    return;
  }
  if (payload) {
    renderPayloadFallback(host, payload);
    return;
  }
  if (!emptyLabel) {
    host.replaceChildren();
    return;
  }
  const empty = document.createElement('p');
  empty.className = 'text-xs text-muted';
  empty.textContent = emptyLabel;
  host.replaceChildren(empty);
}