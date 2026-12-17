import React, { useEffect, useState } from 'react';
import { StarRatingDisplay } from './StarRating.jsx';
import { CompactReviewCard } from './CompactReviewCard.jsx';

function formatReviewMonth(value, language) {
  if (!value) return '';
  try {
    const date = new Date(value);
    return date.toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function GuestReviewCard({ review, language, verifiedLabel, variant = 'banner' }) {
  if (!review) return null;

  const dateLabel = formatReviewMonth(review.createdAt, language);
  const metaLine = [review.guestName, dateLabel].filter(Boolean).join(' · ');
  const subtitleLine =
    review.roomLabel || review.locationLabel || review.stayMeta || '';

  const fallbackAvatar =
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=600&q=80';
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [review?.avatar]);

  if (variant === 'room') {
    const showFooter = Boolean(subtitleLine || (review.locationLabel && review.roomLabel));

    return (
      <CompactReviewCard
        review={review}
        metaSubtitle={dateLabel}
        verifiedLabel={verifiedLabel}
        verifiedVariant="pill"
        showVerified={Boolean(verifiedLabel)}
        titleQuoted={Boolean(review.title)}
        commentClassName="line-clamp-3"
        footer={
          showFooter ? (
            <div className="space-y-0.5 border-t border-border/60 text-[11px] text-muted">
              {subtitleLine ? <p className="line-clamp-1">{subtitleLine}</p> : null}
              {review.locationLabel && review.roomLabel ? (
                <p className="line-clamp-1 text-gold/90">{review.locationLabel}</p>
              ) : null}
            </div>
          ) : null
        }
      />
    );
  }

  const primaryAvatar =
    review.avatar && review.avatar.trim() !== '' ? review.avatar : fallbackAvatar;
  const avatarSrc = imgError ? fallbackAvatar : primaryAvatar;

  return (
    <article
      className="relative rounded-[var(--radius-modal)] overflow-hidden border border-gold/40 bg-gradient-to-r from-slate-950 via-surface to-slate-950 shadow-xl hover:border-gold/60 transition-colors"
    >
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-stretch">
        <div className="flex-1 p-8 sm:p-10 text-left space-y-4 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <StarRatingDisplay value={review.rating} size="lg" />
            {verifiedLabel && (
              <span className="text-[10px] uppercase tracking-[0.2em] text-gold font-bold">
                {verifiedLabel}
              </span>
            )}
          </div>

          {review.title && (
            <h3 className="text-xl sm:text-2xl font-serif font-bold text-text dark:text-white tracking-tight leading-snug">
              &ldquo;{review.title}&rdquo;
            </h3>
          )}

          {review.comment && (
            <p className="text-xs sm:text-sm text-muted dark:text-slate-300 leading-relaxed font-light line-clamp-4 sm:line-clamp-3">
              &ldquo;{review.comment}&rdquo;
            </p>
          )}

          <div className="pt-2 space-y-1 border-t border-border/60 dark:border-white/10">
            {metaLine && (
              <p className="text-xs font-semibold text-text dark:text-white">{metaLine}</p>
            )}
            {subtitleLine && (
              <p className="text-[11px] text-muted dark:text-slate-400 leading-relaxed">{subtitleLine}</p>
            )}
            {review.locationLabel && review.roomLabel && (
              <p className="text-[11px] text-gold/90">{review.locationLabel}</p>
            )}
          </div>
        </div>

        <div className="relative w-full lg:w-56 xl:w-64 shrink-0 min-h-[140px] lg:min-h-0 border-t lg:border-t-0 lg:border-l border-gold/20">
          <img
            src={avatarSrc}
            alt={review.guestName || 'Guest'}
            className="absolute inset-0 w-full h-full object-cover opacity-90 lg:opacity-100"
            loading="lazy"
            onError={() => setImgError(true)}
          />
          <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-l from-slate-950/80 via-slate-950/20 to-transparent pointer-events-none" />
        </div>
      </div>
    </article>
  );
}