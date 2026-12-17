import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { useGuestReviews } from '../../hooks/useGuestReviews.js';
import { useMyGuestReviews } from '../../hooks/useMyGuestReviews.js';
import { GuestReviewCard } from '../reviews/GuestReviewCard.jsx';
import { StarRatingDisplay } from '../reviews/StarRating.jsx';
import { CompactReviewCardSkeleton } from '../ui/Skeleton.jsx';
import { Button } from '../ui/Button.jsx';
import { Modal } from '../ui/Modal.jsx';
import { ListPagination } from '../ui/ListPagination.jsx';
import { ErrorState } from '../ui/ErrorState.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { CustomerAuthGateModal } from '../auth/CustomerAuthGateModal.jsx';
import { ReviewFormModal } from '../reviews/ReviewFormModal.jsx';
import { deleteGuestReview } from '../../services/api/reviewsApi.js';
import { getApiErrorMessage } from '../../services/api/errors.js';
import { formatReviewCalendarDate } from '../../util/mapDishReview.js';
import { handleStayReviewCtaClick, stayReviewHeaderLabel } from '../reviews/stayReviewCta.js';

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

function resolveStayReviewSubmitToast(submitted, t) {
  const status = submitted?.status ?? null;
  if (status === 'approved') {
    return t('home.reviewPublishedNow', 'Thank you! Your review has been published.');
  }
  return t(
    'home.reviewSubmitted',
    'Thank you for your review. It has been submitted and is awaiting approval.'
  );
}

function reviewMatchesRoom(review, roomId) {
  if (!review || roomId == null) return false;
  if (review.roomId != null && Number(review.roomId) === Number(roomId)) return true;
  return false;
}

function MyOwnStayReviewCard({ review, t, language, onEdit, onDelete, deleteLoading }) {
  const status = review.status;
  const isPending = status === 'pending';
  const isRejected = status === 'rejected';
  const isApproved = status === 'approved';
  const dateLabel = formatReviewCalendarDate(review.createdAt, language);
  const metaLine = [review.roomLabel, dateLabel].filter(Boolean).join(' · ');

  return (
    <div
      className={`rounded-2xl border px-4 py-4 sm:px-5 sm:py-5 mb-8 ${
        isApproved ? 'border-gold/35 bg-gold/5' : 'border-dashed border-gold/35 bg-gold/5'
      }`}
    >
      <span className="block text-xs font-semibold uppercase tracking-wide text-gold mb-2">
        {t('rooms.roomReviewYourReview', 'Your review')}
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
            'rooms.roomReviewApprovedLock',
            'This review is published. Contact the resort if you need changes—you cannot edit or delete it here.'
          )}
        </p>
      )}
      {isRejected && (
        <p className="text-xs text-muted leading-relaxed mb-3">
          {t(
            'rooms.roomReviewRejectedDeleteHint',
            'This review was not published. Delete it to remove it from your account before submitting a new one for this stay.'
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {isPending && onEdit && (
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

export function RoomDetailReviews({ roomId, roomName }) {
  const { t, language, user, addToast, bookings, bookingsLoading, bookingsError, refreshMyBookings } =
    useApp();
  const [reviewsPage, setReviewsPage] = useState(1);
  const [authGateOpen, setAuthGateOpen] = useState(false);
  const [writeModalOpen, setWriteModalOpen] = useState(false);
  const [editingReview, setEditingReview] = useState(null);
  const [allReviewsOpen, setAllReviewsOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const ineligibleGuidanceLockRef = useRef(false);

  const numericRoomId = roomId != null ? Number(roomId) : null;
  const reviewsEnabled = Boolean(numericRoomId && numericRoomId > 0);

  const {
    reviews,
    summary,
    loading,
    error,
    reload: reloadPublic,
    pagination,
  } = useGuestReviews(
    {
      status: 'approved',
      room_id: numericRoomId,
      page: reviewsPage,
      per_page: 6,
    },
    { enabled: reviewsEnabled }
  );

  const {
    reviews: myReviews,
    reload: reloadMine,
  } = useMyGuestReviews({ per_page: 50 }, { enabled: Boolean(user) });

  useEffect(() => {
    setReviewsPage(1);
  }, [numericRoomId]);

  useEffect(() => {
    if (!user || !reviewsEnabled) return;
    refreshMyBookings();
  }, [user, reviewsEnabled, refreshMyBookings]);

  const myRoomReviews = useMemo(
    () => (myReviews || []).filter((row) => reviewMatchesRoom(row, numericRoomId)),
    [myReviews, numericRoomId]
  );

  const myDraftReviews = useMemo(
    () => myRoomReviews.filter((row) => row.status === 'pending' || row.status === 'rejected'),
    [myRoomReviews]
  );

  const myEditableDrafts = useMemo(
    () => myRoomReviews.filter((row) => row.status === 'pending'),
    [myRoomReviews]
  );

  const myPublishedReviews = useMemo(
    () => myRoomReviews.filter((row) => row.status === 'approved'),
    [myRoomReviews]
  );

  const myPublishedIds = useMemo(
    () => new Set(myPublishedReviews.map((row) => String(row.id))),
    [myPublishedReviews]
  );

  const eligibleBooking = useMemo(() => {
    if (!user || !numericRoomId) return null;

    for (const booking of bookings || []) {
      const eligibility = booking?.reviewEligibility;
      if (!eligibility?.rooms?.length) continue;

      const roomRow = eligibility.rooms.find(
        (room) => Number(room.room_id) === numericRoomId && !room.already_reviewed
      );
      if (!roomRow) continue;

      return {
        ...booking,
        reviewEligibility: {
          ...eligibility,
          can_review: true,
          rooms: [roomRow],
        },
      };
    }

    return null;
  }, [bookings, numericRoomId, user]);

  const canWriteReview = Boolean(eligibleBooking);

  const hasActiveStayInRoom = useMemo(() => {
    if (!user || numericRoomId == null) return false;
    const activeStatuses = new Set(['pending', 'confirmed', 'checked_in']);
    for (const booking of bookings || []) {
      if (!activeStatuses.has(String(booking.status || '').toLowerCase())) continue;
      const eligibilityRooms = booking.reviewEligibility?.rooms || [];
      if (eligibilityRooms.some((room) => Number(room.room_id) === numericRoomId)) {
        return true;
      }
      const mappedRooms = booking.rooms || [];
      if (
        mappedRooms.some(
          (room) =>
            Number(room.roomId ?? room.id ?? room.room_id) === numericRoomId
        )
      ) {
        return true;
      }
      const rawRooms = booking.raw?.rooms || [];
      if (rawRooms.some((room) => Number(room.id) === numericRoomId)) {
        return true;
      }
    }
    return false;
  }, [bookings, user, numericRoomId]);

  const totalReviews = summary?.totalReviews ?? 0;

  const signedInWithoutEligibility =
    Boolean(user) &&
    !bookingsLoading &&
    !bookingsError &&
    !canWriteReview &&
    myDraftReviews.length === 0;

  const reviewCtaDisabled =
    Boolean(user) && (bookingsLoading || Boolean(bookingsError));
  const averageRating = summary?.averageRating ?? 0;
  const ratingBars = ratingBarsFromDistribution(summary?.distribution, totalReviews);

  const publicReviews = useMemo(
    () => reviews.filter((row) => !myPublishedIds.has(String(row.id))),
    [reviews, myPublishedIds]
  );

  const previewReviews = useMemo(() => publicReviews.slice(0, 4), [publicReviews]);

  const showPublicPreviewOwnOnly =
    !loading &&
    !error &&
    previewReviews.length === 0 &&
    totalReviews > 0 &&
    myPublishedReviews.length > 0;

  const paginationForModal = pagination || {
    page: 1,
    totalPages: 1,
    total: totalReviews,
    startIndex: reviews.length ? 1 : 0,
    endIndex: reviews.length,
  };

  const returnPath =
    numericRoomId != null ? `/room/${numericRoomId}#room-reviews` : undefined;

  const reloadAll = async () => {
    await Promise.all([reloadPublic?.(), reloadMine?.(), refreshMyBookings?.()]);
  };

  const handleReviewSubmitted = async (submitted) => {
    addToast(resolveStayReviewSubmitToast(submitted, t), 'success', 4000);
    setEditingReview(null);
    await reloadAll();
  };

  const handleDeleteReview = async (review) => {
    if (!review?.id) return;
    const ok = window.confirm(
      t('rooms.roomReviewDeleteConfirm', 'Delete this review? This cannot be undone.')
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
    setReviewsPage(1);
    setAllReviewsOpen(true);
  };

  const showEmptyPublic =
    !loading &&
    !error &&
    previewReviews.length === 0 &&
    totalReviews === 0 &&
    myDraftReviews.length === 0 &&
    myPublishedReviews.length === 0;

  const headerReviewLabel = () =>
    stayReviewHeaderLabel({
      user,
      myEditableDrafts,
      t,
      signInKey: 'rooms.roomReviewSignIn',
      signInFallback: 'Sign in to write a review',
      writeKey: 'rooms.writeRoomReview',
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
          'rooms.reviewBookingsLoadError',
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
          'rooms.reviewRejectedDeleteHint',
          'Your previous review was rejected. Delete that draft below before submitting again.'
        ),
        'info',
        5000
      );
      return;
    }
    if (hasActiveStayInRoom) {
      addToast(
        t(
          'rooms.reviewWaitCheckoutHint',
          'You can write a review once your stay in this room is completed or checked out.'
        ),
        'info',
        5000
      );
      return;
    }
    if (myPublishedReviews.length > 0) {
      addToast(
        t(
          'rooms.reviewAlreadyReviewedAll',
          'You have already reviewed your completed stay in this room.'
        ),
        'info',
        5000
      );
      return;
    }
    addToast(
      t(
        'rooms.reviewNoEligibleStay',
        'Only guests with a completed stay in this room can submit a review.'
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

  if (!reviewsEnabled) return null;

  return (
    <section
      id="room-reviews"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-14 lg:mt-16 scroll-mt-36"
      aria-labelledby="room-detail-reviews-heading"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-8">
        <div className="min-w-0">
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
            {t('rooms.roomReviewsEyebrow', 'Guest Impressions')}
          </span>
          <h2
            id="room-detail-reviews-heading"
            className="text-xl sm:text-2xl font-bold font-serif text-text mt-1"
          >
            {t('rooms.roomReviewsTitle', 'Resident Reviews for This Room')}
          </h2>
          {roomName ? (
            <p className="text-xs text-muted mt-1 line-clamp-2">{roomName}</p>
          ) : null}
          {!user && (
            <p className="text-xs text-muted mt-2 max-w-xl leading-relaxed">
              {t(
                'rooms.roomReviewAccountHint',
                'Sign in or create an account to write a review. You can rewrite your submission while it is still awaiting approval.'
              )}
            </p>
          )}
          {signedInWithoutEligibility && (
            <p
              id="room-review-eligibility-hint"
              className="text-xs text-muted mt-2 max-w-xl leading-relaxed"
            >
              {t(
                'rooms.roomReviewEligibilityHint',
                'Reviews are published after a verified stay in this room. Complete your stay here to share feedback.'
              )}
            </p>
          )}
          {user && bookingsError && !bookingsLoading && (
            <p className="text-xs text-rose-400/90 mt-2 max-w-xl leading-relaxed">
              {bookingsError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <Button
            type="button"
            variant="gold"
            size="sm"
            onClick={handleHeaderReviewClick}
            disabled={reviewCtaDisabled}
            isLoading={Boolean(user) && bookingsLoading}
            aria-describedby={
              signedInWithoutEligibility ? 'room-review-eligibility-hint' : undefined
            }
          >
            {headerReviewLabel()}
          </Button>
        </div>
      </div>

      {myDraftReviews.map((review) => (
        <MyOwnStayReviewCard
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
        <MyOwnStayReviewCard
          key={`published-${review.id}`}
          review={review}
          t={t}
          language={language}
          deleteLoading={deleteLoading}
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
          title={t('rooms.roomReviewsLoadError', 'Unable to load reviews')}
          message={error}
          onRetry={reloadPublic}
          retryText={t('common.tryAgain', 'Try again')}
        />
      )}

      {showEmptyPublic && (
        <EmptyState
          title={t('rooms.roomReviewsEmptyTitle', 'No reviews yet for this sanctuary room')}
          description={t(
            'rooms.roomReviewsEmptyDesc',
            'When guests complete a verified stay here, their approved reviews will appear in this section.'
          )}
          actionText={headerReviewLabel()}
          onAction={handleHeaderReviewClick}
          actionVariant="gold"
          actionSize="md"
          actionDisabled={reviewCtaDisabled}
          actionLoading={Boolean(user) && bookingsLoading}
        />
      )}

      {!loading && !error && (previewReviews.length > 0 || totalReviews > 0) && (
        <>
          {totalReviews > 0 && (
            <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-sm mb-8">
              <div className="flex flex-col lg:flex-row lg:items-center gap-8 lg:gap-12">
                <div className="shrink-0 space-y-2">
                  <p className="text-5xl font-serif font-bold text-text tabular-nums leading-none">
                    {averageRating.toFixed(1)}
                  </p>
                  <StarRatingDisplay value={Math.round(averageRating)} size="lg" />
                  <p className="text-sm text-muted">
                    {replaceCount(
                      t('rooms.basedOnVerifiedStays', 'Based on {{count}} verified stay reviews'),
                      totalReviews
                    )}
                  </p>
                </div>
                <ul className="space-y-2.5 flex-1 min-w-0" aria-label={t('resorts.ratingBreakdown', 'Rating breakdown')}>
                  {ratingBars.map((row) => (
                    <li key={row.star} className="flex items-center gap-2 sm:gap-3 text-xs">
                      <span className="w-7 shrink-0 text-muted tabular-nums">{row.star}</span>
                      <div className="flex-1 h-2 rounded-full bg-border/70 overflow-hidden">
                        <div
                          className="h-full bg-gold/80 rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, row.pct))}%` }}
                        />
                      </div>
                      <span className="w-9 shrink-0 text-right text-muted tabular-nums">{row.pct}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {previewReviews.length > 0 ? (
            <ul className="grid grid-cols-1 items-stretch gap-5 p-0 m-0 mb-10 list-none lg:grid-cols-2">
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
            <p className="text-sm text-muted leading-relaxed mb-10">
              {t(
                'rooms.reviewPublicOwnOnlyHint',
                'Your published review is shown above. Other guests’ reviews will appear here when available.'
              )}
            </p>
          ) : null}

          {totalReviews > 4 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleViewAllOpen}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-6 py-2.5 text-sm font-medium text-text hover:bg-surface-hover hover:border-gold/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
              >
                {replaceCount(
                  t('rooms.viewAllRoomReviews', 'View all {{count}} reviews'),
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
          setReviewsPage(1);
        }}
        title={t('rooms.roomReviewsTitle', 'Resident Reviews for This Room')}
        subtitle={roomName}
        maxWidth="3xl"
      >
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {loading && allReviewsOpen ? (
            <CompactReviewCardSkeleton />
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
            onPageChange={(next) => setReviewsPage(next)}
            language={language}
          />
        </div>
      </Modal>

      <CustomerAuthGateModal
        isOpen={authGateOpen}
        onClose={() => setAuthGateOpen(false)}
        t={t}
        returnPath={returnPath}
        titleKey="rooms.roomReviewAuthTitle"
        descKey="rooms.roomReviewAuthDesc"
        titleFallback={t('rooms.roomReviewSignIn', 'Sign in to write a review')}
        descFallback={t(
          'rooms.roomReviewAuthDesc',
          'Sign in or create an account to review your stay in this room.'
        )}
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