/**
 * Opaque idempotency key for a single user intent (e.g. one booking submission).
 * `crypto.randomUUID` only exists in secure contexts (https / localhost), so fall back
 * to getRandomValues and finally Math.random instead of throwing during render.
 */
export function createClientRequestId() {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }

  if (c && typeof c.getRandomValues === 'function') {
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return `bk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
