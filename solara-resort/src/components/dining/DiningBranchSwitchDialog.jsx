import React from 'react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';

export function DiningBranchSwitchDialog({
  isOpen,
  onCancel,
  onConfirm,
  currentBranchName,
  nextBranchName,
  t,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={t('dining.cartBranchSwitchTitle', 'Different kitchen location')}
      subtitle={t(
        'dining.cartBranchSwitchSubtitle',
        'Orders can only be fulfilled from one branch kitchen at a time.'
      )}
      maxWidth="md"
    >
      <div className="space-y-4 text-sm text-text-secondary">
        <p>
          {t('dining.cartCurrentBranchLabel', 'Current cart')}:{' '}
          <span className="text-text font-medium">
            {currentBranchName || t('dining.cartCurrentBranch', 'your current kitchen location')}
          </span>
        </p>
        <p>
          {t('dining.cartNewBranchLabel', 'New item')}:{' '}
          <span className="text-text font-medium">
            {nextBranchName || t('dining.cartNewBranch', 'this location')}
          </span>
        </p>
        <p className="text-xs text-muted">
          {t(
            'dining.cartBranchSwitchNote',
            'Confirming will clear your current cart and start a new order at the selected location.'
          )}
        </p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onCancel}>
            {t('dining.cartBranchSwitchKeep', 'Keep current cart')}
          </Button>
          <Button variant="gold" size="sm" onClick={onConfirm}>
            {t('dining.cartBranchSwitchConfirm', 'Clear cart & switch')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
