/** Booking lookup result status badge styling (shared with BookingLookupPage). */

export function lookupResultIsReconciling(row) {
  if (!row) return false;
  return (
    row.needs_reconciliation === true ||
    String(row.payment_status || '').toLowerCase() === 'reconciliation_needed'
  );
}

export function lookupStatusMeta(status, t, lookupRow) {
  const paymentStatus = lookupRow?.payment_status;
  if (
    lookupRow?.needs_reconciliation === true ||
    String(paymentStatus || '').toLowerCase() === 'reconciliation_needed'
  ) {
    const badgeClass =
      'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
    return {
      label: t('lookup.statusReconciling'),
      color: 'amber',
      badgeClass,
      className: badgeClass,
      description: t('lookup.reconcilingHelp'),
    };
  }
  const s = String(status || '').toLowerCase();
  if (['confirmed', 'checked_in', 'paid', 'completed'].includes(s)) {
    return {
      label: t('lookup.statusConfirmed'),
      className:
        'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    };
  }
  if (['pending', 'pending_payment', 'on_hold', 'partial', 'unpaid'].includes(s)) {
    return {
      label: t('lookup.statusPending'),
      className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20',
    };
  }
  if (['cancelled', 'expired', 'no_show', 'failed'].includes(s)) {
    return {
      label: t('lookup.statusCancelled'),
      className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    };
  }
  return {
    label: String(status || '—')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    className: 'bg-muted/10 text-text-secondary border border-border',
  };
}