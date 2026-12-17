import test from 'node:test';
import assert from 'node:assert/strict';
import { getBookingQuoteReadiness } from '../bookingSelection.js';
import { resortTodayIso } from '../dateUtils.js';

const TODAY = '2026-12-14';
const base = {
  roomIds: [23],
  branchId: 5,
  checkIn: '2026-12-14',
  checkOut: '2026-12-15',
  adults: 2,
  today: TODAY,
};

test('ready when rooms, branch and a future stay are present', () => {
  assert.deepEqual(getBookingQuoteReadiness(base), { ready: true, message: null });
});

test('check-in that rolled into the past is blocked with a message (the API would 422)', () => {
  const r = getBookingQuoteReadiness({ ...base, checkIn: '2026-12-13', checkOut: '2026-12-14' });
  assert.equal(r.ready, false);
  assert.match(r.message, /check-in date has passed/i);
});

test('check-out must be after check-in', () => {
  const r = getBookingQuoteReadiness({ ...base, checkOut: '2026-12-14' });
  assert.equal(r.ready, false);
  assert.ok(r.message);
});

test('missing dates or rooms are not ready', () => {
  assert.equal(getBookingQuoteReadiness({ ...base, checkIn: '' }).ready, false);
  assert.equal(getBookingQuoteReadiness({ ...base, roomIds: [] }).ready, false);
  assert.equal(getBookingQuoteReadiness({ ...base, checkIn: '2026-02-31' }).ready, false);
});

test('missing branch waits silently (still resolving from room details)', () => {
  assert.deepEqual(getBookingQuoteReadiness({ ...base, branchId: undefined }), {
    ready: false,
    message: null,
  });
  assert.equal(getBookingQuoteReadiness({ ...base, branchId: '0' }).ready, false);
  assert.equal(getBookingQuoteReadiness({ ...base, branchId: '5' }).ready, true);
});

test('resort "today" follows Asia/Phnom_Penh, not UTC', () => {
  // 17:01 UTC on Dec 13 is already 00:01 on Dec 14 in Phnom Penh.
  assert.equal(resortTodayIso(new Date('2026-12-13T17:01:00Z')), '2026-12-14');
  assert.equal(resortTodayIso(new Date('2026-12-13T16:59:00Z')), '2026-12-13');
});
