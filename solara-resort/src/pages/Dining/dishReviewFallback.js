/**
 * Curated fallback when the menu API does not yet expose per-dish reviews.
 * Merged in FoodDetailReviews when `dish.reviews` is empty.
 */
export function getFallbackDishReviewBundle(t) {
  return {
    summary: {
      average: 4.5,
      total: 128,
      distributionPct: { 5: 92, 4: 8, 3: 0, 2: 0, 1: 0 },
    },
    reviews: [
      {
        id: 'fallback-sophal',
        guestName: t('dining.mockReviewGuest1', 'Sophal Meas'),
        avatar: 'https://ui-avatars.com/api/?name=Sophal+Meas&background=0ea5e9&color=fff&size=128',
        rating: 5,
        isVerified: true,
        meta: t('dining.mockReviewMeta1', 'Reviewed 2 days ago · Dine-in'),
        comment: t(
          'dining.mockReviewBody1',
          'Silky texture and a perfect balance of Mondulkiri roast with whole milk—exactly what I wanted after a morning swim.'
        ),
      },
      {
        id: 'fallback-david',
        guestName: t('dining.mockReviewGuest2', 'David Harrison'),
        avatar: 'https://ui-avatars.com/api/?name=David+Harrison&background=d4af37&color=1a1a1a&size=128',
        rating: 5,
        isVerified: true,
        meta: t('dining.mockReviewMeta2', 'Reviewed 1 week ago · Resort Guest'),
        comment: t(
          'dining.mockReviewBody2',
          'The barista remembered my preference from yesterday. Consistently excellent—this is my daily ritual at Solara.'
        ),
      },
    ],
  };
}
