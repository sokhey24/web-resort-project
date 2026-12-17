/** Max quantity per menu line in guest dining cart (UI + session cart). */
export const MAX_DINING_LINE_QUANTITY = 20;

export function clampDiningQuantity(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_DINING_LINE_QUANTITY, Math.max(1, Math.floor(n)));
}
