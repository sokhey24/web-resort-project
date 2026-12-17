import React from 'react';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { CompactReviewCardSkeleton } from '../../../components/ui/Skeleton.jsx';
import { HomeReviewsCarousel } from '../../../components/reviews/HomeReviewsCarousel.jsx';
import { StarRatingDisplay } from '../../../components/reviews/StarRating.jsx';
import { RevealOnScroll } from '../../../components/motion/RevealOnScroll.jsx';
import { useHomeCms } from '../context/HomeCmsContext.jsx';
import { useHomeReviews } from '../hooks/useHomeReviews.js';
import { CatalogListLoadingPanel } from '../../../components/common/CatalogListLoading.jsx';

export function HomeReviewsSection() {
  const { cmsReviewsLocalized, cmsContentError } = useHomeCms();
  const {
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
  } = useHomeReviews(cmsReviewsLocalized, cmsContentError);

  if (!showReviewsSection) {
    return null;
  }

  return (
    <RevealOnScroll as="section" className="py-20 bg-surface/30 border-t border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block mb-2">
            {showGuestReviews
              ? t('home.guestReviewsTag', 'Real Guest Reviews')
              : t('home.reviewsTag', 'Guest Impressions')}
          </span>
          <h2 className="text-3xl sm:text-4xl font-serif font-bold text-text tracking-tight mb-4">
            {showGuestReviews
              ? t('home.guestReviewsTitle', 'Words from Our Guests')
              : t('home.reviewsTitle', 'Words from Our Residents')}
          </h2>
          {showGuestReviews && guestReviewSummary ? (
            <div className="flex flex-col items-center justify-center gap-2 text-gold">
              <StarRatingDisplay value={Math.round(Number(guestReviewSummary.avg))} size="lg" />
              <span className="text-xs font-semibold text-text">
                {guestReviewSummary.avg} · {guestReviewSummary.total}{' '}
                {guestReviewSummary.total === 1
                  ? t('home.verifiedReview', 'verified review')
                  : t('home.verifiedReviews', 'verified reviews')}
              </span>
            </div>
          ) : showCmsReviews ? (
            <p className="text-xs text-muted">
              {t('home.cmsTestimonialsNote', 'Stories curated by our resort team')}
            </p>
          ) : null}
        </div>

        <div className="max-w-7xl mx-auto">
          {guestReviewsError && !showGuestReviews && !showCmsReviews && !guestReviewsLoading && (
            <ErrorState
              title={t('home.reviewsErrorTitle', 'Unable to load guest reviews')}
              message={guestReviewsError}
              onRetry={reloadGuestReviews}
            />
          )}
          {showGuestReviewSkeletons && (
            <CatalogListLoadingPanel
              message={t('common.loadingGuestReviews')}
              className="min-h-[min(36vh,18rem)]"
            />
          )}

          {!showGuestReviewSkeletons && homeReviewCarouselItems.length > 0 && (
            <HomeReviewsCarousel items={homeReviewCarouselItems} language={language} t={t} />
          )}
        </div>
      </div>
    </RevealOnScroll>
  );
}
