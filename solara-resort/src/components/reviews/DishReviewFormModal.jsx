import React, { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
import { StarRatingInput } from './StarRating.jsx';
import {
  submitDishReview,
  updateMyDishReview,
} from '../../services/api/reviewsApi.js';
import { getApiErrorMessage, getValidationFieldErrors } from '../../services/api/errors.js';
import { useReviewPolicy } from '../../hooks/useReviewPolicy.js';

export function DishReviewFormModal({
  isOpen,
  onClose,
  dish,
  editingReview,
  dishId,
  t,
  language,
  onSubmitted,
}) {
  const isEdit = Boolean(editingReview?.id);
  const { isDishAutoPublish } = useReviewPolicy();
  const editingPending = isEdit && editingReview?.status === 'pending';
  const useAutoPublishCopy = isDishAutoPublish && !editingPending;

  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    if (isEdit) {
      setRating(editingReview.rating || 0);
      setTitle(editingReview.title || '');
      setComment(editingReview.comment || '');
    } else {
      setRating(0);
      setTitle('');
      setComment('');
    }
    setError('');
    setFieldErrors({});
  }, [isOpen, isEdit, editingReview]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    if (rating < 1) {
      setFieldErrors({ rating: t('home.reviewRatingRequired', 'Please select a star rating.') });
      return;
    }
    if (!comment.trim()) {
      setFieldErrors({ comment: t('home.reviewCommentRequired', 'Please share your experience.') });
      return;
    }

    setSubmitting(true);
    try {
      const body = {
        rating,
        title: title.trim() || undefined,
        comment: comment.trim(),
      };
      let submitted;
      if (isEdit) {
        submitted = await updateMyDishReview(editingReview.id, body);
      } else {
        submitted = await submitDishReview(dishId, body);
      }
      onSubmitted?.(submitted?.data ?? submitted);
      onClose();
    } catch (err) {
      setFieldErrors(getValidationFieldErrors(err));
      setError(getApiErrorMessage(err, t('home.reviewSubmitFailed', 'Unable to submit your review.')));
    } finally {
      setSubmitting(false);
    }
  };

  const categoryLabel = dish?.categoryName || dish?.categoryLabel || '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? t('account.editReview', 'Edit Review') : t('dining.dishWriteReview', 'Write a review')}
      subtitle={
        useAutoPublishCopy
          ? t(
              'dining.dishReviewModalNoticeAuto',
              'Your review will appear on this menu page right after you submit. Our team may still remove inappropriate content.'
            )
          : t('dining.dishReviewModalNotice', 'Reviews are published after team approval.')
      }
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5 text-left">
        {dish?.name && (
          <div className="rounded-xl border border-border bg-bg/40 px-4 py-3 space-y-1">
            <p className="text-sm font-medium text-text">{dish.name}</p>
            {categoryLabel ? (
              <p className="text-xs text-muted">{categoryLabel}</p>
            ) : null}
          </div>
        )}

        <p className="text-xs text-muted leading-relaxed">
          {useAutoPublishCopy
            ? t(
                'dining.dishReviewFormHintAuto',
                'Share your honest experience with this dish. It will be visible to other guests immediately after submission.'
              )
            : t(
                'dining.dishReviewFormHint',
                'Share your honest experience with this dish. Our team moderates submissions before they appear publicly.'
              )}
        </p>

        <div>
          <span className="text-xs font-medium text-text block mb-2">
            {t('home.rating', 'Rating')}
          </span>
          <StarRatingInput
            value={rating}
            onChange={setRating}
            disabled={submitting}
            labels={{
              group: t('home.rating', 'Rating'),
              star: (n) =>
                n === 1
                  ? t('home.rateOneStar', 'Rate 1 star')
                  : language === 'km'
                    ? `វាយផ្កាយ ${n} ផ្កាយ`
                    : `Rate ${n} stars`,
            }}
          />
          {fieldErrors.rating && (
            <p className="text-[11px] text-rose-400 mt-1">{fieldErrors.rating}</p>
          )}
        </div>

        <div>
          <label htmlFor="dish-review-title" className="text-xs font-medium text-text block mb-1.5">
            {t('home.reviewTitle', 'Title')}
          </label>
          <input
            id="dish-review-title"
            type="text"
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('home.reviewTitlePlaceholder', 'Amazing stay')}
            className="w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 py-2 text-sm text-text"
          />
        </div>

        <div>
          <label htmlFor="dish-review-comment" className="text-xs font-medium text-text block mb-1.5">
            {t('home.reviewComment', 'Your review')}
          </label>
          <textarea
            id="dish-review-comment"
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('dining.dishReviewCommentPlaceholder', 'How was the flavor, portion, and presentation?')}
            className="w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 py-2 text-sm text-text resize-y min-h-[96px]"
          />
          {fieldErrors.comment && (
            <p className="text-[11px] text-rose-400 mt-1">{fieldErrors.comment}</p>
          )}
        </div>

        {error && (
          <p className="text-xs text-rose-300/90 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button type="submit" variant="gold" size="sm" disabled={submitting}>
            {submitting
              ? language === 'km'
                ? 'កំពុងដាក់ស្នើ…'
                : 'Submitting…'
              : isEdit
                ? t('account.saveReview', 'Save Review')
                : t('home.submitReview', 'Submit Review')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}