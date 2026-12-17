import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../../../context/AppContext.jsx';
import { useMyGuestReviews } from '../../../hooks/useMyGuestReviews.js';
import { GuestReviewCard } from '../../reviews/GuestReviewCard.jsx';
import { StarRatingDisplay } from '../../reviews/StarRating.jsx';
import { CompactReviewCardSkeleton } from '../../ui/Skeleton.jsx';
import { buildRatingBars } from './branchDetailShared.js';
import { Button } from '../../ui/Button.jsx';
import { Modal } from '../../ui/Modal.jsx';
import { ListPagination } from '../../ui/ListPagination.jsx';
import { ErrorState } from '../../ui/ErrorState.jsx';
import { CustomerAuthGateModal } from '../../auth/CustomerAuthGateModal.jsx';
import { ReviewFormModal } from '../../reviews/ReviewFormModal.jsx';
import { deleteGuestReview } from '../../../services/api/reviewsApi.js';
import { getApiErrorMessage } from '../../../services/api/errors.js';
import { formatReviewCalendarDate } from '../../../util/mapDishReview.js';
import { handleStayReviewCtaClick, stayReviewHeaderLabel } from '../../reviews/stayReviewCta.js';
import { CatalogListLoadingPanel } from '../../common/CatalogListLoading.jsx';

function replaceCount(template, count) {
  return String(template).replace(/\{\{count\}\}|\{count\}/g, String(count));
}

function ratingBarsFromDistribution(distribution, total) {
  return [5, 4, 3, 2, 1].map((star) => {
    const count = Number(distribution?.[star]) || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return { star, pct };
  });
}

function reviewMatchesBranch(review, branchId) {
  if (!review || branchId == null) return false;
  const bid = Number(branchId);
  if (review.branchId != null && Number(review.branchId) === bid) return true;
  if (review.branch_id != null && Number(review.branch_id) === bid) return true;
  return false;
}

function resolveStayReviewSubmitToast(submitted, branch, t) {
  const policy =
    branch?.review_policy ??
    branch?.reviewPolicy ??
    branch?.raw?.review_policy ??
    branch?.raw?.reviewPolicy;
  const status =
    submitted?.status ??
    (submitted && typeof submitted === 'object' && 'data' in submitted ? submitted.data?.status : null);
  if (
    status === 'approved' ||
    status === 'auto_publish' ||
    policy === 'auto_approve' ||
    policy === 'instant'
  ) {
    return t('home.reviewPublishedNow', 'Thank you! Your review has been published.');
  }
  return t(
    'home.reviewSubmitted',
    'Thank you for your review. It has been submitted and is awaiting approval.'
  );
}

function MyOwnBranchReviewCard({ review, t, language, onEdit, onDelete, deleteLoading }) {
  const status = review.status;
  const isPending = status === 'pending';
  const isRejected = status === 'rejected';
  const isApproved = status === 'approved';
  const dateLabel = formatReviewCalendarDate(review.createdAt, language);
  const metaLine = [review.roomLabel, dateLabel].filter(Boolean).join(' · ');

  return (
    <div
      className={`rounded-2xl border px-4 py-4 sm:px-5 sm:py-5 mb-6 ${
        isApproved ? 'border-gold/35 bg-gold/5' : 'border-dashed border-gold/35 bg-gold/5'
      }`}
    >
      <span className="block text-xs font-semibold uppercase tracking-wide text-gold mb-2">
        {t('resorts.branchReviewYourReview', 'Your review')}
      </span>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <StarRatingDisplay value={review.rating} size="sm" />
        {isApproved && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25">
            {t('account.reviewStatusApproved', 'Published')}
          </span>
        )}
        {isPending && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30">
            {t('account.reviewStatusPending', 'Awaiting approval')}
          </span>
        )}
        {isRejected && (
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25">
            {t('account.reviewStatusRejected', 'Rejected')}
          </span>
        )}
      </div>
      {metaLine ? <p className="text-xs text-muted leading-snug mb-2">{metaLine}</p> : null}
      {review.title ? (
        <p className="text-sm font-medium text-text mb-1">{review.title}</p>
      ) : null}
      {review.comment ? (
        <p className="text-sm text-text-secondary leading-relaxed mb-3">{review.comment}</p>
      ) : null}
      {isApproved && (
        <p className="text-xs text-muted leading-relaxed mb-3">
          {t(
            'resorts.branchReviewApprovedLock',
            'This review is published. Contact the resort if you need changes—you cannot edit or delete it here.'
          )}
        </p>
      )}
      {isRejected && (
        <p className="text-xs text-muted leading-relaxed mb-3">
          {t(
            'resorts.branchReviewRejectedDeleteHint',
            'This review was not published. Delete it to remove it from your account before submitting a new one for this stay.'
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {isPending && (
          <Button type="button" variant="gold" size="sm" onClick={onEdit}>
            {t('resorts.rewriteBranchReview', 'Rewrite review')}
          </Button>
        )}
        {(isPending || isRejected) && (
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
        )}
      </div>
    </div>
  );
}

export function BranchReviews({
  branchId,
  branch,
  branchName,
  ratingValue = 0,
  reviews = [],
  summary = null,
  reviewsLoading = false,
  error = null,
  reload,
  pagination = null,
  onReviewsPageChange,
  user = null,
  averageForBars,
}) {
  const { t, language, addToast, bookings, bookingsLoading, bookingsError, refreshMyBookings } =
    useApp();
  const [authGateOpen, setAuthGateOpen] = useState(false);
  const [writeModalOpen, setWriteModalOpen] = useState(false);
  const [editingReview, setEditingReview] = useState(null);
  const [allReviewsOpen, setAllReviewsOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const ineligibleGuidanceLockRef = useRef(false);

  const numericBranchId = branchId != null ? Number(branchId) : null;

  const {
    reviews: myReviews,
    reload: reloadMine,
  } = useMyGuestReviews({ per_page: 50 }, { enabled: Boolean(user) });

  useEffect(() => {
    if (!user || !numericBranchId) return;
    refreshMyBookings();
  }, [user, numericBranchId, refreshMyBookings]);

  const hasApiSummary = summary != null;
  const totalReviews = summary?.totalReviews ?? 0;
  const averageRating = hasApiSummary ? summary.averageRating : ratingValue;

  const ratingBars = useMemo(() => {
    if (hasApiSummary) {
      return ratingBarsFromDistribution(summary.distribution, totalReviews);
    }
    return buildRatingBars(averageForBars ?? ratingValue);
  }, [hasApiSummary, summary, totalReviews, averageForBars, ratingValue]);

  const myBranchReviews = useMemo(
    () => (myReviews || []).filter((row) => reviewMatchesBranch(row, numericBranchId)),
    [myReviews, numericBranchId]
  );

  const myDraftReviews = useMemo(
    () => myBranchReviews.filter((row) => row.status === 'pending' || row.status === 'rejected'),
    [myBranchReviews]
  );

  const myEditableDrafts = useMemo(
    () => myBranchReviews.filter((row) => row.status === 'pending'),
    [myBranchReviews]
  );

  const myPublishedReviews = useMemo(
    () => myBranchReviews.filter((row) => row.status === 'approved'),
    [myBranchReviews]
  );

  const myPublishedIds = useMemo(
    () => new Set(myPublishedReviews.map((row) => String(row.id))),
    [myPublishedReviews]
  );

  const publicReviews = useMemo(
    () => reviews.filter((row) => !myPublishedIds.has(String(row.id))),
    [reviews, myPublishedIds]
  );

  const previewReviews = useMemo(() => publicReviews.slice(0, 4), [publicReviews]);

  const showPublicPreviewOwnOnly =
    !reviewsLoading &&
    !error &&
    previewReviews.length === 0 &&
    totalReviews > 0 &&
    myPublishedReviews.length > 0;

  const eligibleBooking = useMemo(() => {
    const bid = Number(branchId);
    if (!user || !bid) return null;

    for (const booking of bookings || []) {
      const eligibility = booking?.reviewEligibility;
      if (!eligibility?.rooms?.length) continue;

      const branchRooms = eligibility.rooms.filter(
        (room) => !room.already_reviewed && Number(room.branch_id) === bid
      );
      if (branchRooms.length === 0) continue;

      return {
        ...booking,
        reviewEligibility: {
          ...eligibility,
          can_review: true,
          rooms: branchRooms,
        },
      };
    }

    return null;
  }, [bookings, branchId, user]);

  const canWriteReview = Boolean(eligibleBooking);

  const hasActiveStayAtBranch = useMemo(() => {
    if (!user || numericBranchId == null) return false;
    const activeStatuses = new Set(['pending', 'confirmed', 'checked_in']);
    for (const booking of bookings || []) {
      if (!activeStatuses.has(String(booking.status || '').toLowerCase())) continue;
      if (Number(booking.branchId) === numericBranchId) return true;
      const eligibilityRooms = booking.reviewEligibility?.rooms || [];
      if (
        eligibilityRooms.some((room) => Number(room.branch_id) === numericBranchId)
      ) {
        return true;
      }
      const mappedRooms = booking.rooms || [];
      if (
        mappedRooms.some(
          (room) =>
            Number(room.branchId ?? room.branch_id) === numericBranchId
        )
      ) {
        return true;
      }
      const rawRooms = booking.raw?.rooms || [];
      if (
        rawRooms.some(
          (room) =>
            Number(room.branch_id ?? room.branch?.id) === numericBranchId
        )
      ) {
        return true;
      }
    }
    return false;
  }, [bookings, user, numericBranchId]);

  const signedInWithoutEligibility =
    Boolean(user) &&
    !bookingsLoading &&
    !bookingsError &&
    !canWriteReview &&
    myDraftReviews.length === 0;

  const reviewCtaDisabled =
    Boolean(user) && (bookingsLoading || Boolean(bookingsError));

  const returnPath = branchId ? `/facilities/${branchId}#branch-reviews` : undefined;

  const paginationForModal = pagination || {
    page: 1,
    totalPages: 1,
    total: totalReviews,
    startIndex: reviews.length ? 1 : 0,
    endIndex: reviews.length,
  };

  const reloadAll = async () => {
    await Promise.all([reload?.(), reloadMine?.(), refreshMyBookings?.()]);
  };

  const handleReviewSubmitted = async (submitted) => {
    addToast(resolveStayReviewSubmitToast(submitted, branch, t), 'success', 4000);
    setEditingReview(null);
    await reloadAll();
  };

  const handleDeleteReview = async (review) => {
    if (!review?.id) return;
    const ok = window.confirm(
      t('resorts.branchReviewDeleteConfirm', 'Delete this review? This cannot be undone.')
    );
    if (!ok) return;
    setDeleteLoading(true);
    try {
      await deleteGuestReview(review.id);
      addToast(t('account.reviewDeleted', 'Review removed.'), 'success', 2500);
      await reloadAll();
    } catch (err) {
      addToast(
        getApiErrorMessage(err, t('account.reviewDeleteFailed', 'Unable to delete review.')),
        'error'
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleViewAllOpen = () => {
    onReviewsPageChange?.(1);
    setAllReviewsOpen(true);
  };

  const headerReviewLabel = () =>
    stayReviewHeaderLabel({
      user,
      myEditableDrafts,
      t,
      signInKey: 'resorts.reviewSignIn',
      signInFallback: 'Sign in to write a review',
      writeKey: 'resorts.writeBranchReview',
      writeFallback: 'Write a review',
    });

  const openReviewModal = (draftReview = null) => {
    setEditingReview(draftReview);
    setWriteModalOpen(true);
  };

  const showBookingsLoadError = () => {
    addToast(
      bookingsError ||
        t(
          'resorts.reviewBookingsLoadError',
          'Unable to load your reservations. Please try again before writing a review.'
        ),
      'error',
      5000
    );
  };

  const showIneligibleReviewGuidance = () => {
    if (bookingsError) {
      showBookingsLoadError();
      return;
    }
    if (ineligibleGuidanceLockRef.current) return;
    ineligibleGuidanceLockRef.current = true;
    window.setTimeout(() => {
      ineligibleGuidanceLockRef.current = false;
    }, 2000);

    const hasRejectedDraft = myDraftReviews.some((row) => row.status === 'rejected');
    if (hasRejectedDraft) {
      addToast(
        t(
          'resorts.reviewRejectedDeleteHint',
          'Your previous review was rejected. Delete that draft below before submitting again.'
        ),
        'info',
        5000
      );
      return;
    }
    if (hasActiveStayAtBranch) {
      addToast(
        t(
          'resorts.reviewWaitCheckoutHint',
          'You can write a review once your stay at this sanctuary is completed or checked out.'
        ),
        'info',
        5000
      );
      return;
    }
    if (myPublishedReviews.length > 0) {
      addToast(
        t(
          'resorts.reviewAlreadyReviewedAll',
          'You have already reviewed all your completed stays at this sanctuary.'
        ),
        'info',
        5000
      );
      return;
    }
    addToast(
      t(
        'resorts.reviewNoEligibleStay',
        'Only guests with a completed stay at this sanctuary can submit a review.'
      ),
      'info',
      5000
    );
  };

  const handleHeaderReviewClick = () => {
    handleStayReviewCtaClick({
      user,
      bookingsLoading,
      bookingsError,
      canWriteReview,
      myEditableDrafts,
      onRequireAuth: () => setAuthGateOpen(true),
      onBookingsError: showBookingsLoadError,
      onOpenNewReview: () => openReviewModal(null),
      onOpenRewriteReview: (draft) => openReviewModal(draft),
      onIneligible: showIneligibleReviewGuidance,
    });
  };

  return (
    <section id="branch-reviews" className="scroll-mt-36 space-y-6" aria-labelledby="branch-reviews-heading">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
            {t('resorts.reviewsEyebrow', 'Guest Impressions')}
          </span>
          <h2
            id="branch-reviews-heading"
            className="text-xl sm:text-2xl font-serif font-bold text-text mt-1"
          >
            {t('resorts.reviewsTitle', 'Verified Resident Reviews')}
          </h2>
          {branchName ? (
            <p className="text-[11px] text-muted mt-1 sr-only">
              {t('resorts.reviewsForBranch', 'Reviews for {name}').replace('{name}', branchName)}
            </p>
          ) : null}
          {!user && (
            <p className="text-xs text-muted mt-2 max-w-xl leading-relaxed">
              {t(
                'resorts.reviewAccountHint',
                'Sign in or create an account to write a review. Completed stays at this sanctuary can be reviewed anytime while approval is pending.'
              )}
            </p>
          )}
          {signedInWithoutEligibility && (
            <p
              id="branch-review-eligibility-hint"
              className="text-xs text-muted mt-2 max-w-xl leading-relaxed"
            >
              {t(
                'resorts.reviewEligibilityHint',
                'Reviews come from verified stays at this sanctuary. Complete a stay here to share your experience.'
              )}
            </p>
          )}
          {user && bookingsError && !bookingsLoading && (
            <p className="text-xs text-rose-400/90 mt-2 max-w-xl leading-relaxed">
              {bookingsError}
            </p>
          )}
        </div>

        <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
          {averageRating > 0 && totalReviews > 0 && (
            <div className="flex items-center gap-2 text-gold sm:order-last">
              <StarRatingDisplay value={Math.round(averageRating)} size="md" />
              <span className="text-sm font-semibold tabular-nums">{averageRating.toFixed(2)}</span>
            </div>
          )}
          <Button
            type="button"
            variant="gold"
            size="sm"
            onClick={handleHeaderReviewClick}
            disabled={reviewCtaDisabled}
            isLoading={Boolean(user) && bookingsLoading}
            aria-describedby={
              signedInWithoutEligibility ? 'branch-review-eligibility-hint' : undefined
            }
          >
            {headerReviewLabel()}
          </Button>
        </div>
      </div>

      {myDraftReviews.map((review) => (
        <MyOwnBranchReviewCard
          key={review.id}
          review={review}
          t={t}
          language={language}
          onEdit={() => openReviewModal(review)}
          onDelete={() => handleDeleteReview(review)}
          deleteLoading={deleteLoading}
        />
      ))}

      {myPublishedReviews.map((review) => (
        <MyOwnBranchReviewCard
          key={`published-${review.id}`}
          review={review}
          t={t}
          language={language}
          deleteLoading={deleteLoading}
        />
      ))}

      {error && !reviewsLoading && (
        <ErrorState
          title={t('resorts.reviewsLoadError', 'Unable to load reviews')}
          message={error}
          onRetry={reload}
          retryText={t('common.tryAgain', 'Try again')}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6" data-branch-id={branchId}>
        <div className="lg:col-span-2 p-5 rounded-[var(--radius-card)] bg-surface border border-border space-y-3">
          <p className="text-xs uppercase tracking-widest text-muted">
            {t('resorts.ratingBreakdown', 'Rating breakdown')}
          </p>
          {hasApiSummary || ratingBars.length > 0 ? (
            ratingBars.map((row) => (
              <div key={row.star} className="flex items-center gap-3 text-xs">
                <span className="w-8 text-muted tabular-nums">{row.star}</span>
                <div className="flex-1 h-2 rounded-full bg-bg-secondary overflow-hidden">
                  <div
                    className="h-full bg-gold/80 rounded-full transition-all duration-500"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
                <span className="w-10 text-right text-muted tabular-nums">{row.pct}%</span>
              </div>
            ))
          ) : (
            <p className="text-xs text-muted">
              {t('resorts.noReviewsYet', 'Guest reviews will appear here after verified stays.')}
            </p>
          )}
          {hasApiSummary && totalReviews > 0 && (
            <p className="text-[11px] text-muted pt-1 border-t border-border/60">
              {replaceCount(
                t('resorts.basedOnVerifiedStays', 'Based on {{count}} verified stay reviews'),
                totalReviews
              )}
            </p>
          )}
        </div>

        <div className="lg:col-span-3 min-w-0">
          {reviewsLoading &&
          previewReviews.length === 0 &&
          myDraftReviews.length === 0 &&
          myPublishedReviews.length === 0 ? (
            <CatalogListLoadingPanel
              message={t('common.loadingGuestReviews')}
              className="min-h-[min(36vh,18rem)]"
            />
          ) : !error &&
            previewReviews.length === 0 &&
            myDraftReviews.length === 0 &&
            myPublishedReviews.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-border bg-surface/40 px-6 py-10 text-center space-y-4 min-h-[200px]">
              <p className="text-sm text-muted max-w-md leading-relaxed">
                {t('resorts.noReviewsYet', 'Guest reviews will appear here after verified stays.')}
              </p>
              <Button
                type="button"
                variant="gold"
                size="md"
                onClick={handleHeaderReviewClick}
                disabled={reviewCtaDisabled}
                isLoading={Boolean(user) && bookingsLoading}
              >
                {headerReviewLabel()}
              </Button>
            </div>
          ) : !error && previewReviews.length > 0 ? (
            <ul className="grid grid-cols-1 items-stretch gap-5 p-0 m-0 list-none lg:grid-cols-2">
              {previewReviews.map((review) => (
                <li key={review.id} className="flex h-full min-h-0">
                  <GuestReviewCard
                    review={review}
                    language={language}
                    verifiedLabel={t('home.verified', 'Verified Resident')}
                    variant="room"
                  />
                </li>
              ))}
            </ul>
          ) : showPublicPreviewOwnOnly ? (
            <p className="text-sm text-muted leading-relaxed py-4">
              {t(
                'resorts.reviewPublicOwnOnlyHint',
                'Your published review is shown above. Other guests’ reviews will appear here when available.'
              )}
            </p>
          ) : null}

          {!error && totalReviews > 4 && (
            <div className="flex justify-center mt-8">
              <button
                type="button"
                onClick={handleViewAllOpen}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-6 py-2.5 text-sm font-medium text-text hover:bg-surface-hover hover:border-gold/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
              >
                {replaceCount(
                  t('resorts.viewAllBranchReviews', 'View all {{count}} reviews'),
                  totalReviews
                )}
                <ChevronRight className="w-4 h-4 text-muted" aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={allReviewsOpen}
        onClose={() => {
          setAllReviewsOpen(false);
          onReviewsPageChange?.(1);
        }}
        title={t('resorts.reviewsTitle', 'Verified Resident Reviews')}
        subtitle={branchName}
        maxWidth="3xl"
      >
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {reviewsLoading && allReviewsOpen ? (
            <CatalogListLoadingPanel
              message={t('common.loadingGuestReviews')}
              className="min-h-[min(28vh,14rem)] py-10"
            />
          ) : (
            <ul className="grid grid-cols-1 items-stretch gap-4 p-0 m-0 list-none">
              {publicReviews.map((review) => (
                <li key={review.id} className="flex h-full min-h-0">
                  <GuestReviewCard
                    review={review}
                    language={language}
                    verifiedLabel={t('home.verified', 'Verified Resident')}
                    variant="room"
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
            onPageChange={(next) => onReviewsPageChange?.(next)}
            language={language}
          />
        </div>
      </Modal>

      <CustomerAuthGateModal
        isOpen={authGateOpen}
        onClose={() => setAuthGateOpen(false)}
        t={t}
        returnPath={returnPath}
        titleKey="resorts.reviewAuthTitle"
        descKey="resorts.reviewAuthDesc"
        titleFallback="Sign in to review your stay"
        descFallback="Sign in or create an account to review a completed stay at this sanctuary."
      />

      <ReviewFormModal
        isOpen={writeModalOpen}
        onClose={() => {
          setWriteModalOpen(false);
          setEditingReview(null);
        }}
        booking={editingReview ? undefined : eligibleBooking}
        editingReview={editingReview}
        t={t}
        language={language}
        onSubmitted={handleReviewSubmitted}
      />
    </section>
  );
}