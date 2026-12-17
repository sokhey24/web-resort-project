import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { buildBookingPath } from '../util/bookingSelection.js';
import { normalizeRoomIds } from '../util/roomIds.js';
import {
  archiveBookingDraftSnapshot,
  clearReplacingRoomId,
  draftHasSelectedRooms,
  getBookingWizardStep,
  getReplacingRoomId,
  isCrossBranchSelection,
  resolveRoomBranchId,
  setReplacingRoomId,
} from '../util/bookingRoomWorkflow.js';
import { BranchChangeConfirmDialog } from '../components/booking/BranchChangeConfirmDialog.jsx';
import { ROUTES } from '../config/routes.js';

function buildStayDraftUpdates({ stay, bookingDraft, room }) {
  const checkIn = stay?.checkIn ?? bookingDraft.checkIn;
  const checkOut = stay?.checkOut ?? bookingDraft.checkOut;
  const adults = stay?.adults ?? bookingDraft.adults;
  const children = stay?.children ?? bookingDraft.children;
  return {
    checkIn,
    checkOut,
    adults,
    children,
    roomTypeId: room?.roomTypeId ?? bookingDraft.roomTypeId ?? null,
    branchId: room?.branchId ?? bookingDraft.branchId ?? null,
    branchName: room?.branchName || room?.raw?.branch?.name || bookingDraft.branchName || '',
  };
}

function resolveParentResort(room) {
  if (room.resortSnapshot) return room.resortSnapshot;
  if (room.branchId) {
    return {
      id: room.branchId,
      name: room.branchName || room.resortName,
      catalogKind: 'branch',
      resortId: room.resortId,
    };
  }
  return { id: room.resortId, name: room.resortName };
}

/**
 * Unified add / replace / change-room selection for catalog cards and branch flows.
 */
export function useBookingRoomActions() {
  const navigate = useNavigate();
  const {
    bookingDraft,
    setRoomForBooking,
    addRoomToStay,
    replaceRoomInStay,
    addToast,
    t,
  } = useApp();

  const [branchPrompt, setBranchPrompt] = useState(null);

  const replacingRoomId = useMemo(() => getReplacingRoomId(), [bookingDraft.roomIds]);

  const finalizeNavigation = useCallback(
    ({ draftUpdates, destination = 'booking', roomIds: explicitRoomIds }) => {
      const merged = { ...bookingDraft, ...draftUpdates };
      const ids = explicitRoomIds?.length
        ? explicitRoomIds
        : normalizeRoomIds(merged);
      const savedStep = getBookingWizardStep();
      const path =
        destination === 'booking'
          ? buildBookingPath({
              roomIds: ids,
              checkIn: merged.checkIn,
              checkOut: merged.checkOut,
              adults: merged.adults,
              children: merged.children,
              couponCode: merged.couponCode,
              step: savedStep && savedStep >= 1 && savedStep <= 3 ? savedStep : 1,
            })
          : ROUTES.booking;
      navigate(path);
    },
    [bookingDraft, navigate]
  );

  const selectRoomForStay = useCallback(
    ({
      room,
      stay,
      navigateTo = 'booking',
      forceAppend = false,
      forceReplace = false,
    }) => {
      if (!room?.id) return { ok: false };

      const parentResort = resolveParentResort(room);
      const draftUpdates = buildStayDraftUpdates({ stay, bookingDraft, room });
      const roomIdNum = Number(room.id);
      const existingIds = normalizeRoomIds(bookingDraft);
      const replaceId = getReplacingRoomId();
      const roomBranchId = resolveRoomBranchId(room);

      if (replaceId) {
        if (!existingIds.includes(replaceId)) {
          clearReplacingRoomId();
          addToast(
            t(
              'booking.replaceTargetMissing',
              'The room you were changing is no longer in your stay. Pick a room to add instead.'
            ),
            'error'
          );
          return { ok: false };
        }
        if (existingIds.includes(roomIdNum) && roomIdNum !== replaceId) {
          addToast(
            t('booking.roomAlreadyInStay', 'This room is already in your stay.'),
            'error'
          );
          return { ok: false };
        }
        if (isCrossBranchSelection(bookingDraft, roomBranchId)) {
          addToast(
            t(
              'booking.replaceSameBranch',
              'Choose a replacement room at the same sanctuary branch.'
            ),
            'error'
          );
          return { ok: false };
        }

        replaceRoomInStay(replaceId, parentResort, room, { draftUpdates });
        clearReplacingRoomId();
        const nextIds = existingIds.map((id) => (id === replaceId ? roomIdNum : id));
        addToast(
          t('booking.roomReplaced', 'Room updated in your stay') + `: ${room.name}`,
          'success'
        );
        finalizeNavigation({ draftUpdates, destination: navigateTo, roomIds: nextIds });
        return { ok: true, mode: 'replace' };
      }

      if (existingIds.includes(roomIdNum)) {
        addToast(t('booking.roomAlreadyInStay', 'This room is already in your stay.'), 'info');
        return { ok: false };
      }

      const shouldAppend =
        forceAppend ||
        (!forceReplace &&
          draftHasSelectedRooms(bookingDraft) &&
          !isCrossBranchSelection(bookingDraft, roomBranchId));

      if (
        draftHasSelectedRooms(bookingDraft) &&
        isCrossBranchSelection(bookingDraft, roomBranchId)
      ) {
        setBranchPrompt({
          room,
          parentResort,
          draftUpdates,
          navigateTo,
          nextBranchName:
            room.branchName || room.raw?.branch?.name || parentResort.name || '',
        });
        return { ok: false, pendingBranch: true };
      }

      if (shouldAppend) {
        addRoomToStay(parentResort, room, { draftUpdates });
        addToast(t('booking.addedToStay', 'Added to your stay') + `: ${room.name}`, 'success');
        finalizeNavigation({
          draftUpdates,
          destination: navigateTo,
          roomIds: [...existingIds, roomIdNum],
        });
      } else {
        setRoomForBooking(parentResort, room, { draftUpdates });
        addToast(`${t('toast.roomSelected', 'Selected for reservation')}: ${room.name}`, 'success');
        finalizeNavigation({
          draftUpdates,
          destination: navigateTo,
          roomIds: [roomIdNum],
        });
      }

      return { ok: true, mode: shouldAppend ? 'append' : 'new' };
    },
    [
      addRoomToStay,
      addToast,
      bookingDraft,
      finalizeNavigation,
      replaceRoomInStay,
      setRoomForBooking,
      t,
    ]
  );

  const beginChangeRoom = useCallback((targetRoomId) => {
    const id = Number(targetRoomId);
    if (!id) return;
    setReplacingRoomId(id);
  }, []);

  const cancelChangeRoom = useCallback(() => {
    clearReplacingRoomId();
  }, []);

  const branchDialog = branchPrompt ? (
    <BranchChangeConfirmDialog
      isOpen
      currentBranchName={bookingDraft.branchName}
      nextBranchName={branchPrompt.nextBranchName}
      t={t}
      onKeepCurrent={() => setBranchPrompt(null)}
      onStartNew={() => {
        archiveBookingDraftSnapshot(bookingDraft);
        const { parentResort, room, draftUpdates, navigateTo } = branchPrompt;
        setBranchPrompt(null);
        setRoomForBooking(parentResort, room, { draftUpdates });
        addToast(
          t('booking.newDraftStarted', 'Started a new booking at the selected branch.'),
          'info'
        );
        finalizeNavigation({
          draftUpdates,
          destination: navigateTo,
          roomIds: [Number(room.id)],
        });
      }}
    />
  ) : null;

  return {
    selectRoomForStay,
    beginChangeRoom,
    cancelChangeRoom,
    replacingRoomId,
    branchDialog,
  };
}
