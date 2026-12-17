import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapDishReviewFromApi } from '../mapDishReview.js';

describe('mapDishReviewFromApi avatar', () => {
  it('maps profile_image_url from raw API row', () => {
    const mapped = mapDishReviewFromApi({
      id: 1,
      rating: 5,
      comment: 'Great',
      user: {
        name: 'Sokhy Vann',
        profile_image_url: 'https://cdn.example.com/profile_images/a.jpg',
      },
    });
    assert.equal(mapped.avatar, 'https://cdn.example.com/profile_images/a.jpg');
    assert.equal(mapped.guestName, 'Sokhy Vann');
  });

  it('resolves profile_image via resolveStorageUrl when profile_image_url is absent', () => {
    const mapped = mapDishReviewFromApi({
      id: 2,
      rating: 4,
      comment: 'Good',
      user: {
        name: 'Sokhy Vann',
        profile_image: 'profile_images/a.jpg',
      },
    });
    assert.ok(mapped.avatar);
    assert.match(mapped.avatar, /profile_images\/a\.jpg$/);
  });

  it('preserves avatar when re-mapping an already-mapped DTO', () => {
    const dto = {
      id: 3,
      guestName: 'Sokhy Vann',
      avatar: 'https://cdn.example.com/profile_images/a.jpg',
      rating: 5,
      comment: 'Great',
    };
    const remapped = mapDishReviewFromApi(dto);
    assert.equal(remapped.avatar, 'https://cdn.example.com/profile_images/a.jpg');
    assert.equal(remapped.guestName, 'Sokhy Vann');
    assert.doesNotMatch(remapped.avatar, /ui-avatars\.com/);
  });

  it('falls back to ui-avatars when user has no profile image fields', () => {
    const mapped = mapDishReviewFromApi({
      id: 4,
      rating: 3,
      comment: 'Okay',
      user: { name: 'Sokhy Vann' },
    });
    assert.match(mapped.avatar, /ui-avatars\.com/);
  });
});