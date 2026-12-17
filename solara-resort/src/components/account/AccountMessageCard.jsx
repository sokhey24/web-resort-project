import React from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { StarRatingDisplay } from '../reviews/StarRating.jsx';
import { Button } from '../ui/Button.jsx';
import { dateLocaleForLanguage, formatOrderDate } from '../../util/accountLocale.js';
import { resolveStorageUrl } from '../../util/media.js';

function formatRelativeTime(createdAt, language = 'en') {
  if (!createdAt) return null;
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;

  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const locale = dateLocaleForLanguage(language);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  const absSec = Math.abs(diffSec);
  if (absSec < 60) return rtf.format(diffSec, 'second');

  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');

  const diffHour = Math.round(diffSec / 3600);
  if (Math.abs(diffHour) < 24) return rtf.format(diffHour, 'hour');

  const diffDay = Math.round(diffSec / 86400);
  if (Math.abs(diffDay) < 7) return rtf.format(diffDay, 'day');

  const diffWeek = Math.round(diffSec / 604800);
  if (Math.abs(diffWeek) < 5) return rtf.format(diffWeek, 'week');

  const diffMonth = Math.round(diffSec / 2592000);
  if (Math.abs(diffMonth) < 12) return rtf.format(diffMonth, 'month');

  const diffYear = Math.round(diffSec / 31536000);
  return rtf.format(diffYear, 'year');
}

function avatarSrc(user) {
  const raw = user?.avatar;
  if (!raw) {
    const label = encodeURIComponent(user?.name || 'Guest');
    return `https://ui-avatars.com/api/?name=${label}&background=d4af37&color=1a1a1a&size=128`;
  }
  return resolveStorageUrl(raw) || raw;
}

const KIND_DEFAULTS = {
  stay_review: 'Stay Review',
  dish_review: 'Dish Review',
  booking_request: 'Booking Request',
  booking_cancel: 'Cancellation',
  activity_request: 'Activity Request',
  service_request: 'Service Inquiry',
  contact_message: 'Contact Message',
  table_note: 'Dining Note',
};

function kindLabel(kind, t) {
  return t(`account.messageKind.${kind}`, KIND_DEFAULTS[kind] ?? kind);
}

function statusBadgeClass(status) {
  switch (status) {
    case 'approved':
    case 'confirmed':
    case 'completed':
    case 'checked_in':
    case 'checked_out':
      return 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25';
    case 'pending':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30';
    case 'rejected':
    case 'cancelled':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25';
    default:
      return 'bg-surface-elevated text-muted border border-border';
  }
}

function statusLabel(status, t) {
  if (!status) return null;
  const key = `account.messageStatus.${status}`;
  const fallbacks = {
    pending: 'Pending',
    approved: 'Approved',
    confirmed: 'Confirmed',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
    completed: 'Completed',
  };
  return t(key, fallbacks[status] ?? status);
}

function isReviewKind(kind) {
  return kind === 'stay_review' || kind === 'dish_review';
}

export function AccountMessageCard({
  item,
  user,
  language = 'en',
  t,
  onEdit,
  onDelete,
  deleteLoading = false,
}) {
  if (!item) return null;

  const displayName = user?.name || t('account.guestLabel', 'Guest');
  const calendarDate = formatOrderDate(item.created_at, language);
  const relativeDate = formatRelativeTime(item.created_at, language);
  const dateLine = [calendarDate, relativeDate].filter(Boolean).join(' · ');

  const permissions = item.permissions ?? {};
  const canEdit = Boolean(permissions.can_edit);
  const canDelete = Boolean(permissions.can_delete);
  const showRating = isReviewKind(item.kind) && item.rating != null;
  const isReadOnlyRequest = item.category === 'requests' && !canEdit && !canDelete;

  const showPublishedStayHint =
    item.kind === 'stay_review' && item.status === 'approved' && !canDelete;

  const contextHref = item.context_href;
  const contextLabel = item.context_label;

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-sm">
      <div className="flex gap-4">
        <img
          src={avatarSrc(user)}
          alt=""
          className="w-12 h-12 rounded-full object-cover border border-border shrink-0"
          loading="lazy"
        />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-semibold text-text text-sm">{displayName}</p>
            <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-gold/12 text-gold border border-gold/25">
              {kindLabel(item.kind, t)}
            </span>
            {item.status ? (
              <span
                className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${statusBadgeClass(item.status)}`}
              >
                {statusLabel(item.status, t)}
              </span>
            ) : null}
          </div>

          {dateLine ? (
            <p className="text-xs text-muted leading-snug" title={calendarDate}>
              {dateLine}
            </p>
          ) : null}

          {showRating ? (
            <StarRatingDisplay value={item.rating} size="md" className="pt-0.5" />
          ) : null}

          {item.title ? <p className="text-sm font-medium text-text">{item.title}</p> : null}

          {item.body ? (
            <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-wrap">{item.body}</p>
          ) : null}

          {contextLabel && contextHref ? (
            <Link
              to={contextHref}
              className="inline-flex text-xs font-medium text-gold hover:underline"
            >
              {contextLabel}
            </Link>
          ) : contextLabel ? (
            <p className="text-xs text-muted">{contextLabel}</p>
          ) : null}

          {(canEdit || canDelete || showPublishedStayHint || isReadOnlyRequest) && (
            <MessageCardFooter
              canEdit={canEdit}
              canDelete={canDelete}
              deleteLoading={deleteLoading}
              onEdit={onEdit}
              onDelete={onDelete}
              item={item}
              showPublishedStayHint={showPublishedStayHint}
              isReadOnlyRequest={isReadOnlyRequest}
              t={t}
            />
          )}
        </div>
      </div>
    </article>
  );
}

function MessageCardFooter({
  canEdit,
  canDelete,
  deleteLoading,
  onEdit,
  onDelete,
  item,
  showPublishedStayHint,
  isReadOnlyRequest,
  t,
}) {
  return (
    <div className="pt-2 flex flex-col gap-2 border-t border-border/60 mt-2">
      <div className="flex flex-wrap gap-2">
        {canEdit && onEdit ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onEdit(item)}>
            {t('account.editReview', 'Edit')}
          </Button>
        ) : null}
        {canDelete && onDelete ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onDelete(item)}
            disabled={deleteLoading}
            className="text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
          >
            {deleteLoading ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                {t('common.loading', 'Loading…')}
              </span>
            ) : (
              t('account.deleteReview', 'Delete')
            )}
          </Button>
        ) : null}
      </div>
      {showPublishedStayHint ? (
        <p className="text-[11px] text-muted leading-snug">
          {t(
            'account.cannotDeletePublishedStay',
            'Published stay reviews cannot be removed online.'
          )}
        </p>
      ) : null}
      {isReadOnlyRequest ? (
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
          {t('account.requestSubmitted', 'Request submitted')}
        </span>
      ) : null}
    </div>
  );
}