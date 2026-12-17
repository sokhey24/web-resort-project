import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bookingIsInReconciliation } from '../bookingStatusLabels.js';
import { bookingIsReconciling } from '../mapBooking.js';
import { lookupResultIsReconciling, lookupStatusMeta } from '../lookupStatusMeta.js';

const t = (key) => {
  const labels = {
    'lookup.statusReconciling': 'Under verification',
    'lookup.reconcilingHelp': 'Payment received; our team is confirming your reservation.',
    'lookup.statusConfirmed': 'Confirmed',
  };
  return labels[key] ?? key;
};

describe('bookingIsInReconciliation', () => {
  it('returns true when paymentStatus is reconciliation_needed', () => {
    assert.equal(
      bookingIsInReconciliation({ paymentStatus: 'reconciliation_needed', status: 'pending' }),
      true
    );
  });

  it('returns true when isReconciling flag is set on mapped booking', () => {
    assert.equal(
      bookingIsInReconciliation({
        isReconciling: true,
        paymentStatus: 'paid',
        raw: { status: 'pending' },
      }),
      true
    );
  });

  it('returns true when raw API payload needs reconciliation', () => {
    const raw = { needs_reconciliation: true, payment_status: 'paid' };
    assert.equal(bookingIsReconciling(raw), true);
    assert.equal(
      bookingIsInReconciliation({ paymentStatus: 'paid', raw }),
      true
    );
  });

  it('returns false for ordinary confirmed bookings', () => {
    assert.equal(
      bookingIsInReconciliation({ paymentStatus: 'paid', status: 'confirmed', raw: {} }),
      false
    );
  });
});

describe('lookupStatusMeta reconciliation', () => {
  it('returns amber badge config when payment_status is reconciliation_needed', () => {
    const row = { status: 'pending', payment_status: 'reconciliation_needed' };
    assert.equal(lookupResultIsReconciling(row), true);
    const meta = lookupStatusMeta(row.status, t, row);
    assert.equal(meta.color, 'amber');
    assert.equal(meta.label, 'Under verification');
    assert.equal(meta.description, 'Payment received; our team is confirming your reservation.');
    assert.match(meta.badgeClass, /amber/);
    assert.equal(meta.className, meta.badgeClass);
  });

  it('returns amber config when needs_reconciliation is true', () => {
    const row = { status: 'confirmed', needs_reconciliation: true };
    const meta = lookupStatusMeta(row.status, t, row);
    assert.equal(meta.color, 'amber');
    assert.match(meta.badgeClass, /amber-100/);
  });
});