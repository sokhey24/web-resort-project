import React from 'react';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';

function roomLine(room, t) {
  const roomName = String(room?.name || '').trim();
  const roomNumber = String(room?.roomNumber || room?.room_number || '').trim();
  const roomType = String(room?.type || '').trim();

  return (
    <div
      key={room?.id ?? `${roomNumber}-${roomName}`}
      className="rounded-[var(--radius-button)] border border-border bg-bg p-3 text-left space-y-1"
    >
      {roomName ? <p className="font-medium text-text">{roomName}</p> : null}
      {roomNumber ? (
        <p className="text-xs text-muted">
          {t('booking.roomNumberLabel', 'Room')}: {roomNumber}
        </p>
      ) : null}
      {roomType ? (
        <p className="text-xs text-muted">
          {t('rooms.roomTypeLabel', 'Type')}: {roomType}
        </p>
      ) : null}
    </div>
  );
}

export function CancelRoomConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  room,
  rooms,
  isLastRoom = false,
  isClearAll = false,
  isMultiRemove = false,
  roomCount = 0,
  hasPendingHold = false,
  // Optional copy overrides (used by the payment page, which shares this dialog and flow).
  titleOverride,
  subtitleOverride,
  keepLabelOverride,
  confirmLabelOverride,
  isSubmitting = false,
  t,
}) {
  const roomList = Array.isArray(rooms) && rooms.length > 0 ? rooms : room ? [room] : [];

  if (!isClearAll && !isMultiRemove && !room) return null;
  if (isMultiRemove && roomList.length === 0) return null;

  const defaultTitle = isClearAll
    ? t('booking.clearAllTitle', 'Clear all rooms from this stay?')
    : isMultiRemove
      ? t('booking.removeMultipleRoomsTitle', 'Remove selected rooms?')
      : isLastRoom
        ? t('booking.cancelLastRoomTitle', 'Clear Reservation Draft?')
        : t('booking.cancelRoomTitle', 'Remove Room from Stay');

  const defaultSubtitle = isClearAll
    ? t(
        'booking.clearAllDesc',
        'This will remove all selected rooms from your reservation draft. Your dates and sanctuary branch will remain saved so you can browse accommodations easily.'
      )
    : isMultiRemove
      ? t(
          'booking.removeMultipleRoomsDesc',
          'These accommodations will be removed from your stay draft. Other selected rooms will remain.'
        )
      : isLastRoom
        ? t(
            'booking.cancelLastRoomDesc',
            'This is the only room in your stay. Removing it will clear your reservation and return you to browsing rooms.'
          )
        : t(
            'booking.cancelRoomDesc',
            'Are you sure you want to remove this accommodation from your stay?'
          );

  const defaultKeepLabel = isClearAll
    ? t('booking.keepSelection', 'Keep My Selection')
    : t('booking.keepRoom', 'Keep Room');

  const defaultConfirmLabel = isClearAll
    ? t('booking.clearAllAndBrowse', 'Clear All & Browse Rooms')
    : isMultiRemove
      ? t('booking.confirmRemoveMultiple', 'Remove Selected Rooms')
      : isLastRoom
        ? t('booking.clearAndBrowse', 'Remove & Browse Rooms')
        : t('booking.confirmRemove', 'Remove Room');

  const title = titleOverride ?? defaultTitle;
  const subtitle = subtitleOverride ?? defaultSubtitle;
  const keepLabel = keepLabelOverride ?? defaultKeepLabel;
  const confirmLabel = confirmLabelOverride ?? defaultConfirmLabel;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle} maxWidth="md">
      <div className="space-y-4 text-sm">
        {isClearAll ? (
          <div className="rounded-[var(--radius-button)] border border-border bg-bg p-3 text-left">
            <p className="text-sm text-text">
              {roomCount}{' '}
              {t('booking.clearAllCountSuffix', 'accommodations selected in current stay')}
            </p>
          </div>
        ) : isMultiRemove ? (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {roomList.map((r) => roomLine(r, t))}
          </div>
        ) : roomList.length === 1 ? (
          roomLine(roomList[0], t)
        ) : null}

        {hasPendingHold ? (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {t(
              'booking.cancelRoomPendingHoldNote',
              'An in-progress checkout hold for this stay will be released.'
            )}
          </p>
        ) : null}

        <p className="text-xs text-muted">
          {t(
            'booking.removeRoomInventoryNote',
            'Removing a room from your draft releases it for other guests. This is not the same as cancelling a confirmed reservation.'
          )}
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            {keepLabel}
          </Button>
          <Button variant="danger" size="sm" onClick={onConfirm} disabled={isSubmitting}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
