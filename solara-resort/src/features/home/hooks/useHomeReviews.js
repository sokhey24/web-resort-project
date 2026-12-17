import { useMemo } from 'react';
import { useApp } from '../../../context/AppContext.jsx';
import { useGuestReviews } from '../../../hooks/useGuestReviews.js';

export function useHomeReviews(cmsReviewsLocalized, cmsContentError) {
  const { t, language } = useApp();

  const {
    reviews: approvedGuestReviews,
    loading: guestReviewsLoading,
    error: guestReviewsError,
    summary: guestReviewsSummary,
    reload: reloadGuestReviews,
  } = useGuestReviews({ status: 'approved', per_page: 30 });

  const showGuestReviews = approvedGuestReviews.length > 0;
  const showCmsReviews =
    cmsReviewsLocalized.length > 0 &&
    !showGuestReviews &&
    !guestReviewsLoading &&
    !cmsContentError;

  const showGuestReviewSkeletons =
    guestReviewsLoading && !showGuestReviews && !showCmsReviews;
  const showReviewsSection =
    guestReviewsLoading ||
    showGuestReviews ||
    showCmsReviews ||
    Boolean(guestReviewsError);

  const guestReviewSummary = useMemo(() => {
    if (!showGuestReviews) return null;
    if (guestReviewsSummary?.totalReviews > 0) {
      return {
        avg: guestReviewsSummary.averageRating.toFixed(2),
        total: guestReviewsSummary.totalReviews,
      };
    }
    return null;
  }, [guestReviewsSummary, showGuestReviews]);

  const homeReviewCarouselItems = useMemo(() => {
    if (showGuestReviews) {
      return approvedGuestReviews.map((review) => ({
        key: `api-${review.id}`,
        review,
        verifiedLabel: t('home.verified', 'Verified'),
      }));
    }
    if (showCmsReviews) {
      return cmsReviewsLocalized.map((review) => ({
        key: `cms-${review.id}`,
        review: {
          id: review.id,
          guestName: review.author,
          avatar: review.avatar,
          rating: review.rating,
          title: review.title,
          comment: review.comment,
          stayMeta: [review.country, review.date].filter(Boolean).join(' · '),
          roomLabel: review.stayType || '',
        },
        verifiedLabel: undefined,
      }));
    }
    return [];
  }, [showGuestReviews, showCmsReviews, approvedGuestReviews, cmsReviewsLocalized, t]);

  return {
    language,
    t,
    showReviewsSection,
    showGuestReviews,
    showCmsReviews,
    showGuestReviewSkeletons,
    guestReviewSummary,
    homeReviewCarouselItems,
    guestReviewsError,
    guestReviewsLoading,
    reloadGuestReviews,
  };
}
