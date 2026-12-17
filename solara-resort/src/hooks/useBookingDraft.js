import { useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext.jsx';
import {
  branchAsBookingResort,
  buildBranchBookingDraftUpdates,
  buildBranchBookingPath,
} from '../util/branchBooking.js';
import { draftHasSelectedRooms, isCrossBranchSelection, resolveRoomBranchId } from '../util/bookingRoomWorkflow.js';
import { normalizeRoomIds } from '../util/roomIds.js';

/** Booking draft persisted in AppContext (dates, guests, room selections). */
export function useBookingDraft() {
  const { bookingDraft, updateBookingDraft, setRoomForBooking } = useApp();
  const bookingDraftRef = useRef(bookingDraft);
  bookingDraftRef.current = bookingDraft;

  const primeBranchStay = useCallback(
    (branch, stay) => {
      if (!branch?.id) return;
      const draftUpdates = buildBranchBookingDraftUpdates({
        branch,
        room: null,
        stay,
        bookingDraft: bookingDraftRef.current,
      });
      updateBookingDraft(draftUpdates);
    },
    [updateBookingDraft],
  );

  const beginBranchRoomBooking = useCallback(
    ({ branch, room, stay }) => {
      if (!branch?.id || !room?.id) {
        return '/booking';
      }

      const draftUpdates = buildBranchBookingDraftUpdates({
        branch,
        room,
        stay,
        bookingDraft,
      });

      const resort = branchAsBookingResort(branch);
      const roomBranchId = resolveRoomBranchId(room) ?? Number(branch.id);
      const existingIds = normalizeRoomIds(bookingDraft);
      const sameBranch =
        !draftHasSelectedRooms(bookingDraft) ||
        !isCrossBranchSelection(bookingDraft, roomBranchId);
      const roomNum = Number(room.id);
      let nextIds = existingIds;

      if (sameBranch && existingIds.length > 0 && !existingIds.includes(roomNum)) {
        setRoomForBooking(resort, room, { append: true, draftUpdates });
        nextIds = [...existingIds, roomNum];
      } else {
        setRoomForBooking(resort, room, { draftUpdates });
        nextIds = [roomNum];
      }

      return buildBranchBookingPath({
        room,
        stay,
        bookingDraft,
        couponCode: bookingDraft.couponCode,
        roomIds: nextIds,
      });
    },
    [bookingDraft, setRoomForBooking]
  );

  return {
    bookingDraft,
    updateBookingDraft,
    primeBranchStay,
    beginBranchRoomBooking,
  };
}
