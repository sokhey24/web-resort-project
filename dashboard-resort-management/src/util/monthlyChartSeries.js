const MONTH_ORDER = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Always 12 points (Jan–Dec) so bar/area charts use the full width with zero months included.
 */
export function normalizeMonthlyRevenueSeries(monthlyRevenue) {
  const revenueByIndex = new Map();

  (Array.isArray(monthlyRevenue) ? monthlyRevenue : []).forEach((row) => {
    const name = row?.month;
    if (name == null) return;
    const idx = MONTH_ORDER.findIndex((m) => m.toLowerCase() === String(name).toLowerCase());
    if (idx >= 0) {
      revenueByIndex.set(idx, Number(row.revenue) || 0);
    }
  });

  return MONTH_SHORT.map((short, idx) => ({
    month: short,
    revenue: revenueByIndex.get(idx) ?? 0,
    sort: idx,
  }));
}