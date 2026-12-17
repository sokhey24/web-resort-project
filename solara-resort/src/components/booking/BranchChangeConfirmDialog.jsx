import React from 'react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';

export function BranchChangeConfirmDialog({
  isOpen,
  onKeepCurrent,
  onStartNew,
  currentBranchName,
  nextBranchName,
  t,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onKeepCurrent}
      title={t('booking.branchChangeTitle', 'Different sanctuary branch')}
      subtitle={t(
        'booking.branchChangeDesc',
        'Your current stay draft is for one branch. Adding a room from another branch requires starting a separate booking.'
      )}
      maxWidth="md"
    >
      <div className="space-y-4 text-sm text-text-secondary">
        <p>
          {t('booking.branchChangeCurrent', 'Current draft')}:{' '}
          <span className="text-text font-medium">{currentBranchName || '—'}</span>
        </p>
        <p>
          {t('booking.branchChangeNext', 'Selected room branch')}:{' '}
          <span className="text-text font-medium">{nextBranchName || '—'}</span>
        </p>
        <p className="text-xs text-muted">
          {t(
            'booking.branchChangeArchiveNote',
            'Starting a new booking saves your previous draft locally so it is not lost silently.'
          )}
        </p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onKeepCurrent}>
            {t('booking.keepCurrentStay', 'Keep Current Stay')}
          </Button>
          <Button variant="gold" size="sm" onClick={onStartNew}>
            {t('booking.startNewBooking', 'Start New Booking')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
