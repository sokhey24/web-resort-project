import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roomCatalogParamsFromCriteria } from '../searchParams.js';

describe('roomCatalogParamsFromCriteria max_price', () => {
  it('omits max_price when no budget cap is applied', () => {
    const params = roomCatalogParamsFromCriteria(
      { branchId: 1, checkIn: '2026-06-01', checkOut: '2026-06-05' },
      { page: 1, per_page: 8 }
    );
    assert.equal(params.max_price, undefined);
  });

  it('sends max_price only when criteria includes a positive cap', () => {
    const params = roomCatalogParamsFromCriteria(
      { maxPrice: 650 },
      { page: 1 }
    );
    assert.equal(params.max_price, 650);
  });

  it('does not send max_price for zero or missing maxPrice', () => {
    const params = roomCatalogParamsFromCriteria({ maxPrice: 0 }, { page: 1 });
    assert.equal(params.max_price, undefined);
  });
});