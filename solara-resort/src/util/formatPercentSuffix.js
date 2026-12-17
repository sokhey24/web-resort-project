/** Append " (10%)" when rate is a decimal fraction (0.1). */
export function formatPercentSuffix(rate) {
  const percent = Math.round(Number(rate) * 10000) / 100;
  return percent > 0 ? ` (${percent}%)` : '';
}
