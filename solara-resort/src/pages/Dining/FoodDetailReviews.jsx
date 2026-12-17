import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { StarRatingDisplay } from '../../components/reviews/StarRating.jsx';
import { CompactReviewCard } from '../../components/reviews/CompactReviewCard.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { CompactReviewCardSkeleton } from '../../components/ui/Skeleton.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { ListPagination } from '../../components/ui/ListPagination.jsx';
import { mapDishReviewFromApi } from '../../util/mapDishReview.js';


function replaceCount(template, count) {
  return String(template).replace(/\{\{count\}\}|\{count\}/g, String(count));
}

function reviewMetaSubtitle(review) {
  return [review.meta, review.formattedDate].filter(Boolean).join(' · ');
}

function ratingDistributionFromReviews(reviews) {
  const counts = [0, 0, 0, 0, 0];
  reviews.forEach((row) => {
    const star = Math.round(Number(row.rating) || 0);
    if (star >= 1 && star <= 5) counts[star - 1] += 1;
  });
  const total = counts.reduce((a, b) => a + b, 0);
  return { counts, total, isPercent: false };
}

function distributionFromApi(dist) {
  const counts = [0, 0, 0, 0, 0];
  if (dist && typeof dist === 'object') {
    [1, 2, 3, 4, 5].forEach((star) => {
      counts[star - 1] = Number(dist[star]) || 0;
    });
  }
  const total = counts.reduce((a, b) => a + b, 0);
  return { counts, total, isPercent: false };
}

function DistributionBars({ counts, total, isPercent, t, showAllStarRows = false }) {
  if (total <= 0) return null;

  const starRows = showAllStarRows ? [5, 4, 3, 2, 1] : [5, 4, 3];

  return (
    <ul className="space-y-2.5 flex-1 min-w-0" aria-label={t('dining.ratingDistribution', 'Rating distribution')}>
      {starRows.map((star) => {
        const raw = counts[star - 1];
        const pct = isPercent ? raw : total > 0 ? Math.round((raw / total) * 100) : 0;
        return (
          <li key={star} className="flex items-center gap-2 sm:gap-3 text-xs">
            <span className="w-7 shrink-0 text-muted tabular-nums flex items-center gap-0.5">
              {star}
              <span className="text-amber-500" aria-hidden>
                ★
              </span>
            </span>
            <div className="flex-1 h-2 rounded-full bg-border/70 overflow-hidden">
              <div
                className="h-full bg-amber-500/90 dark:bg-amber-400/90 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                role="presentation"
              />
            </div>
            <span className="w-9 shrink-0 text-right text-muted tabular-nums">{pct}%</span>
          </li>
        );
      })}
    </ul>
  );
}

function isAlreadyMappedDishReview(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.user != null || row.guest_name != null) return false;
  return Boolean(row.guestName) && Boolean(row.avatar);
}

function MyOwnReviewCard({ review, t, onEdit, onDelete, deleteLoading }) {
  const status = review.status;
  const isPending = status === 'pending';
  const isRejected = status === 'rejected';
  const isApproved = status === 'approved';

  return (
    <div
      className={`rounded-2xl border px-4 py-4 sm:px-5 sm:py-5 mb-8 ${
        isApproved
          ? 'border-gold/35 bg-gold/5'
          : 'border-dashed border-gold/35 bg-gold/5'
      }`}
    >
      <span className="block text-xs font-semibold uppercase tracking-wide text-gold mb-2">
        {t('dining.dishReviewYourReview', 'Your review')}
      </span>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <StarRatingDisplay value={review.rating} size="sm" />
        {isApproved && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25">
            {t('dining.dishReviewPublishedBadge', 'Your published review')}
          </span>
        )}
        {isPending && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30">
            {t('dining.dishReviewPendingBadge', 'Pending approval')}
          </span>
        )}
        {isRejected && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25">
            {t('dining.dishReviewRejectedBadge', 'Rejected')}
          </span>
        )}
      </div>
      {reviewMetaSubtitle(review) ? (
        <p className="text-xs text-muted leading-snug mb-2">{reviewMetaSubtitle(review)}</p>
      ) : null}
      {review.comment ? (
        <p className="text-sm text-text-secondary leading-relaxed mb-3">{review.comment}</p>
      ) : null}
      {(isPending || isApproved || isRejected) && (
        <div className="flex flex-wrap gap-2">
          {isPending && (
            <Button type="button" variant="outline" size="sm" onClick={onEdit}>
              {t('account.editReview', 'Edit Review')}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onDelete}
            disabled={deleteLoading}
            className="text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
          >
            {t('account.deleteReview', 'Delete')}
          </Button>
        </div>
      )}
    </div>
  );
}

export function FoodDetailReviews({
  dish,
  t,
  language,
  reviews: reviewsProp,
  summary: summaryProp,
  distribution: distributionProp,
  pagination = null,
  myReviews: myReviewsProp = null,
  myReview = null,
  eligibility = null,
  isAuthenticated = false,
  loading = false,
  error = null,
  onRetry,
  onOpenWriteModal,
  onOpenSignIn,
  onEditPendingReview,
  onDeletePendingReview,
  deletePendingLoading = false,
  onAllReviewsPageChange,
}) {
  const [allReviewsOpen, setAllReviewsOpen] = useState(false);

  const apiReviews = useMemo(() => {
    const source = Array.isArray(reviewsProp)
      ? reviewsProp
      : Array.isArray(dish?.reviews)
        ? dish.reviews
        : [];
    return source
      .map((raw) =>
        isAlreadyMappedDishReview(raw) ? raw : mapDishReviewFromApi(raw, { language, t })
      )
      .filter(Boolean);
  }, [reviewsProp, dish?.reviews, language, t]);

  const bundle = useMemo(() => {
    if (apiReviews.length > 0 || summaryProp) {
      const summaryFromApi =
        summaryProp && typeof summaryProp === 'object'
          ? {
              average:
                Number(summaryProp.average_rating ?? summaryProp.averageRating) || 0,
              total:
                Number(summaryProp.total_reviews ?? summaryProp.totalReviews) ||
                apiReviews.length,
            }
          : null;

      const computed =
        summaryFromApi ||
        (apiReviews.length > 0
          ? {
              average: apiReviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / apiReviews.length,
              total: apiReviews.length,
            }
          : null);

      const distribution =
        distributionProp && typeof distributionProp === 'object'
          ? distributionFromApi(distributionProp)
          : ratingDistributionFromReviews(apiReviews);

      return {
        reviews: apiReviews,
        summary: computed,
        distribution,
      };
    }

    return { reviews: [], summary: null, distribution: null };
  }, [apiReviews, summaryProp, distributionProp]);

  const verifiedLabel = t('dining.verifiedDiner', 'Verified');
  const totalReviews = bundle.summary?.total ?? 0;

  const myReviews = useMemo(() => {
    if (Array.isArray(myReviewsProp) && myReviewsProp.length > 0) return myReviewsProp;
    return myReview ? [myReview] : [];
  }, [myReviewsProp, myReview]);

  const myDraftReviews = useMemo(
    () => myReviews.filter((row) => row.status === 'pending' || row.status === 'rejected'),
    [myReviews]
  );

  const myPublishedReviews = useMemo(
    () => myReviews.filter((row) => row.status === 'approved'),
    [myReviews]
  );

  const myPublishedIds = useMemo(
    () => new Set(myPublishedReviews.map((row) => String(row.id))),
    [myPublishedReviews]
  );

  const writeReviewLabel =
    eligibility?.already_reviewed && eligibility?.can_review
      ? t('dining.dishWriteReviewRepeat', 'Review your recent order')
      : t('dining.dishWriteReview', 'Write a review');

  const publicReviews = useMemo(
    () => bundle.reviews.filter((row) => !myPublishedIds.has(String(row.id))),
    [bundle.reviews, myPublishedIds]
  );

  const paginationForModal = pagination || {
    page: 1,
    totalPages: 1,
    total: totalReviews,
    startIndex: apiReviews.length ? 1 : 0,
    endIndex: apiReviews.length,
  };

  const handleViewAllOpen = () => {
    onAllReviewsPageChange?.(1);
    setAllReviewsOpen(true);
  };

  return (
    <section className="mt-12" aria-labelledby="food-detail-reviews-heading">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-8">
        <h2
          id="food-detail-reviews-heading"
          className="text-xl sm:text-2xl font-bold font-serif text-text min-w-0"
        >
          {t('dining.dishReviewsTitle', 'Customer Reviews')}
        </h2>

        <div className="flex flex-wrap gap-2 shrink-0">
          {!isAuthenticated && (
            <Button type="button" variant="outline" size="sm" onClick={onOpenSignIn}>
              {t('dining.dishReviewSignIn', 'Sign in to write a review')}
            </Button>
          )}
          {isAuthenticated && eligibility?.can_review && (
            <Button type="button" variant="gold" size="sm" onClick={onOpenWriteModal}>
              {writeReviewLabel}
            </Button>
          )}
        </div>
      </div>

      {myDraftReviews.map((review) => (
        <MyOwnReviewCard
          key={review.id}
          review={review}
          t={t}
          onEdit={() => onEditPendingReview?.(review)}
          onDelete={() => onDeletePendingReview?.(review)}
          deleteLoading={deletePendingLoading}
        />
      ))}

      {myPublishedReviews.map((review) => (
        <MyOwnReviewCard
          key={`published-${review.id}`}
          review={review}
          t={t}
          onEdit={() => onEditPendingReview?.(review)}
          onDelete={() => onDeletePendingReview?.(review)}
          deleteLoading={deletePendingLoading}
        />
      ))}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((key) => (
            <CompactReviewCardSkeleton key={key} />
          ))}
        </div>
      )}

      {error && !loading && (
        <ErrorState
          title={t('dining.dishReviewsLoadError', 'Unable to load reviews')}
          message={error}
          onRetry={onRetry}
          retryText={t('common.tryAgain', 'Try again')}
        />
      )}

      {!loading && !error && bundle.reviews.length === 0 && !bundle.summary?.total && (
        <p className="text-sm text-muted text-center py-8" role="status">
          {t('dining.dishReviewsEmptyTitle', 'No dish reviews yet')}
        </p>
      )}

      {!loading && !error && (bundle.reviews.length > 0 || (bundle.summary && totalReviews > 0)) && (
        <>
          {bundle.summary && totalReviews > 0 && (
            <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-sm mb-8">
              <div className="flex flex-col lg:flex-row lg:items-center gap-8 lg:gap-12">
                <div className="shrink-0 space-y-2">
                  <p className="text-5xl font-serif font-bold text-text tabular-nums leading-none">
                    {bundle.summary.average.toFixed(1)}
                  </p>
                  <StarRatingDisplay value={Math.round(bundle.summary.average)} size="lg" />
                  <p className="text-sm text-muted">
                    {replaceCount(
                      t('dining.basedOnVerifiedDiners', 'Based on {{count}} customer reviews'),
                      totalReviews
                    )}
                  </p>
                </div>
                {bundle.distribution && (
                  <DistributionBars
                    counts={bundle.distribution.counts}
                    total={bundle.distribution.total}
                    isPercent={bundle.distribution.isPercent}
                    t={t}
                  />
                )}
              </div>
            </div>
          )}

          {publicReviews.length > 0 && (
            <ul className="grid grid-cols-1 items-stretch gap-5 p-0 m-0 mb-10 list-none lg:grid-cols-2">
              {publicReviews.slice(0, 2).map((review) => (
                <li key={review.id} className="flex h-full min-h-0">
                  <CompactReviewCard
                    review={review}
                    metaSubtitle={reviewMetaSubtitle(review)}
                    verifiedLabel={verifiedLabel}
                    verifiedVariant="check"
                    showVerified={Boolean(review.isVerified && verifiedLabel)}
                    isOwnReview={myPublishedIds.has(String(review.id))}
                    ownBadgeLabel={t('dining.dishReviewPublishedBadge', 'Your published review')}
                  />
                </li>
              ))}
            </ul>
          )}

          {totalReviews > 0 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleViewAllOpen}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-6 py-2.5 text-sm font-medium text-text hover:bg-surface-hover hover:border-gold/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
              >
                {replaceCount(
                  t('dining.viewAllCustomerReviews', 'View all {{count}} customer reviews'),
                  totalReviews
                )}
                <ChevronRight className="w-4 h-4 text-muted" aria-hidden />
              </button>
            </div>
          )}
        </>
      )}

      <Modal
        isOpen={allReviewsOpen}
        onClose={() => {
          setAllReviewsOpen(false);
          onAllReviewsPageChange?.(1);
        }}
        title={t('dining.dishReviewsTitle', 'Customer Reviews')}
        subtitle={dish?.name}
        maxWidth="3xl"
      >
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {loading && allReviewsOpen ? (
            <CompactReviewCardSkeleton />
          ) : (
            <ul className="grid grid-cols-1 items-stretch gap-4 p-0 m-0 list-none">
              {apiReviews.map((review) => (
                <li key={review.id} className="flex h-full min-h-0">
                  <CompactReviewCard
                    review={review}
                    metaSubtitle={reviewMetaSubtitle(review)}
                    verifiedLabel={verifiedLabel}
                    verifiedVariant="check"
                    showVerified={Boolean(review.isVerified && verifiedLabel)}
                    isOwnReview={myPublishedIds.has(String(review.id))}
                    ownBadgeLabel={t('dining.dishReviewPublishedBadge', 'Your published review')}
                  />
                </li>
              ))}
            </ul>
          )}
          <ListPagination
            page={paginationForModal.page}
            totalPages={paginationForModal.totalPages}
            total={paginationForModal.total}
            startIndex={paginationForModal.startIndex}
            endIndex={paginationForModal.endIndex}
            onPageChange={(next) => onAllReviewsPageChange?.(next)}
            language={language}
          />
        </div>
      </Modal>
    </section>
  );
}