import React, { useEffect, useState } from 'react';
import { StarRatingDisplay } from './StarRating.jsx';

function uiAvatarsUrl(guestName) {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(guestName || 'Guest')}&background=d4af37&color=1a1a1a&size=128`;
}

export function CompactReviewCard({
  review,
  metaSubtitle = '',
  verifiedLabel,
  verifiedVariant = 'check',
  showVerified = true,
  isOwnReview = false,
  ownBadgeLabel,
  titleQuoted = false,
  commentClassName = '',
  footer = null,
  className = '',
  avatarAlt = '',
}) {
  if (!review) return null;

  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [review?.avatar]);

  const hasAvatar = Boolean(review?.avatar && String(review.avatar).trim());
  const avatarSrc = !hasAvatar || imgError ? uiAvatarsUrl(review?.guestName) : review.avatar;

  const highlight = isOwnReview ? 'border-gold/45 ring-1 ring-gold/20' : 'border-border';

  return (
    <article
      className={`h-full w-full flex flex-col rounded-2xl border bg-surface p-5 sm:p-6 shadow-sm ${highlight} ${className}`.trim()}
    >
      <div className="flex min-w-0 flex-1 gap-4">
        <img
          src={avatarSrc}
          alt={avatarAlt}
          className="h-12 w-12 shrink-0 rounded-full border border-border object-cover"
          loading="lazy"
          onError={() => setImgError(true)}
        />
        <div className="flex min-w-0 flex-1 flex-col space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-semibold text-text">{review.guestName}</p>
            {isOwnReview && ownBadgeLabel ? (
              <span className="rounded-full border border-gold/30 bg-gold/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">
                {ownBadgeLabel}
              </span>
            ) : null}
            {showVerified && verifiedLabel ? (
              verifiedVariant === 'pill' ? (
                <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">
                  {verifiedLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  <span aria-hidden>✔</span>
                  {verifiedLabel}
                </span>
              )
            ) : null}
          </div>

          {metaSubtitle ? (
            <p className="text-xs leading-snug text-muted">{metaSubtitle}</p>
          ) : null}

          <StarRatingDisplay value={review.rating} size="md" className="pt-0.5" />

          {review.title ? (
            titleQuoted ? (
              <h3 className="line-clamp-2 font-serif text-lg font-semibold leading-snug tracking-tight text-text">
                &ldquo;{review.title}&rdquo;
              </h3>
            ) : (
              <p className="text-sm font-medium text-text">{review.title}</p>
            )
          ) : null}

          {review.comment ? (
            <p
              className={`flex-1 text-sm leading-relaxed text-text-secondary ${commentClassName}`.trim()}
            >
              {review.comment}
            </p>
          ) : !footer ? (
            <div className="min-h-0 flex-1" aria-hidden />
          ) : null}

          {footer ? <div className="mt-auto pt-3">{footer}</div> : null}
        </div>
      </div>
    </article>
  );
}