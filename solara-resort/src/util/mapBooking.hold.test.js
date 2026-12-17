import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bookingNeedsPayment } from './mapBooking.js';
import { checkoutHoldStatusLabel } from './bookingStatusLabels.js';

describe('checkout hold (frontend)', () => {
  it('blocks payment when hold expired', () => {
    const booking = {
      apiId: 1,
      status: 'pending',
      balanceDue: 120,
      paymentStatus: 'unpaid',
      checkoutHoldExpired: true,
      checkoutHoldActive: false,
    };
    assert.equal(bookingNeedsPayment(booking), false);
    assert.match(checkoutHoldStatusLabel(booking, null), /Hold expired/);
  });

  it('allows payment while hold active', () => {
    const booking = {
      apiId: 2,
      status: 'pending',
      balanceDue: 120,
      paymentStatus: 'unpaid',
      checkoutHoldExpired: false,
      checkoutHoldActive: true,
    };
    assert.equal(bookingNeedsPayment(booking), true);
    assert.equal(checkoutHoldStatusLabel(booking, null), 'Completing payment');
  });
});
