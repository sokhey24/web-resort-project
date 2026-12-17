export const MAX_COMPACT_PAGE_BUTTONS = 3;

/** At most three page numbers (current ± neighbors); use Previous/Next for the rest. */
export function getVisiblePages(current, total, maxShown = MAX_COMPACT_PAGE_BUTTONS) {
  const safeTotal = Math.max(1, total);
  const safeCurrent = Math.min(Math.max(1, current), safeTotal);
  if (safeTotal <= maxShown) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }
  let start = Math.max(1, safeCurrent - 1);
  let end = Math.min(safeTotal, start + maxShown - 1);
  start = Math.max(1, end - maxShown + 1);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}