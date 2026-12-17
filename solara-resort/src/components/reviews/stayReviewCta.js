/**
 * Shared header CTA label + click routing for stay reviews (branch / room pages).
 * Guests must sign in; signed-in users rewrite pending drafts before starting a new review.
 */
export function stayReviewHeaderLabel({
  user,
  myEditableDrafts,
  t,
  signInKey,
  signInFallback,
  writeKey,
  writeFallback,
  rewriteKey = 'resorts.rewriteBranchReview',
  rewriteFallback = 'Rewrite review',
}) {
  if (!user) {
    return t(signInKey, signInFallback);
  }
  if (myEditableDrafts?.length > 0) {
    return t(rewriteKey, rewriteFallback);
  }
  return t(writeKey, writeFallback);
}

export function handleStayReviewCtaClick({
  user,
  bookingsLoading,
  bookingsError,
  canWriteReview,
  myEditableDrafts,
  onRequireAuth,
  onBookingsError,
  onOpenNewReview,
  onOpenRewriteReview,
  onIneligible,
}) {
  if (!user) {
    onRequireAuth?.();
    return;
  }
  if (bookingsLoading) {
    return;
  }
  if (bookingsError) {
    onBookingsError?.();
    return;
  }
  if (myEditableDrafts?.length > 0) {
    onOpenRewriteReview?.(myEditableDrafts[0]);
    return;
  }
  if (canWriteReview) {
    onOpenNewReview?.();
    return;
  }
  onIneligible?.();
}