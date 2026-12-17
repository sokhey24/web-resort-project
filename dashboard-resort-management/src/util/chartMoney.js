/** Tooltip / table: full currency with grouping. */
export function formatCurrency(value) {
  const n = Number(value) || 0;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/** Y-axis: human-readable USD without spurious “$0.004k” on small amounts. */
export function formatChartAxisMoney(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);

  if (abs >= 1_000_000) {
    return `$${(n / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}M`;
  }
  if (abs >= 1_000) {
    const scaled = n / 1_000;
    const digits = abs >= 10_000 ? 0 : 1;
    return `$${scaled.toLocaleString("en-US", { maximumFractionDigits: digits })}k`;
  }

  return `$${n.toLocaleString("en-US", { maximumFractionDigits: abs >= 100 ? 0 : 2 })}`;
}