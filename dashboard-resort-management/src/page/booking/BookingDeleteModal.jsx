import { useMemo, useState } from "react";
import { Button, Input, message } from "antd";
import { MdClose } from "react-icons/md";
import { request } from "../../util/request";
import { BOOKING_NEXT_STATUSES } from "./bookingFormUtils";

const DELETABLE_STATUSES = new Set(["pending", "confirmed", "cancelled", "checked_out"]);

export function canCancelBooking(status) {
  return (BOOKING_NEXT_STATUSES[status] ?? []).includes("cancelled");
}

export function canDeleteBooking(status) {
  return DELETABLE_STATUSES.has(status) && !["checked_in", "completed"].includes(status);
}

export function canRemoveRoomsFromBooking(booking) {
  return ["pending", "confirmed"].includes(booking?.status) && (booking?.rooms?.length ?? 0) > 1;
}

function firstError(res) {
  const errors = res?.errors ?? {};
  return (
    errors.booking?.[0] ??
    errors.status?.[0] ??
    errors.room_ids?.[0] ??
    errors.message
  );
}

export default function BookingDeleteModal({ booking, mode = "delete", onClose, onDone, dark }) {
  const [busy, setBusy] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const rooms = useMemo(() => (Array.isArray(booking?.rooms) ? booking.rooms : []), [booking?.rooms]);
  const [selectedRoomIds, setSelectedRoomIds] = useState(() => []);

  const code = booking?.booking_code ?? `BK-${booking?.id}`;
  const guestName = booking?.user?.name ?? "this guest";

  const toggleRoom = (roomId) => {
    setSelectedRoomIds((prev) => {
      if (prev.includes(roomId)) {
        return prev.filter((id) => id !== roomId);
      }
      if (prev.length >= rooms.length - 1) {
        message.warning("At least one room must stay on this booking.");
        return prev;
      }
      return [...prev, roomId];
    });
  };

  const handleConfirm = async () => {
    setBusy(true);
    let res;
    if (mode === "cancel") {
      const reason = cancellationReason.trim() || "Cancelled by staff from booking list";
      res = await request(`admin/bookings/${booking.id}/status`, "put", {
        status: "cancelled",
        cancellation_reason: reason,
      });
    } else if (mode === "removeRooms") {
      if (selectedRoomIds.length === 0) {
        message.warning("Select at least one room to remove.");
        setBusy(false);
        return;
      }
      if (selectedRoomIds.length >= rooms.length) {
        message.warning("Keep at least one room on the booking, or cancel the booking instead.");
        setBusy(false);
        return;
      }
      res = await request("admin/booking-rooms/remove", "post", {
        booking_id: booking.id,
        room_ids: selectedRoomIds,
      });
    } else {
      res = await request(`admin/bookings/${booking.id}`, "delete");
    }
    setBusy(false);

    if (res?.errors) {
      message.error(firstError(res) ?? "Request failed");
      return;
    }

    if (mode === "cancel") message.success("Booking cancelled successfully.");
    else if (mode === "removeRooms") message.success("Selected rooms removed from booking");
    else message.success("Booking deleted");

    onDone?.();
    onClose?.();
  };

  const modalClass = `rounded-xl shadow-2xl w-full max-w-md p-6 ${dark ? "bg-gray-800 border border-gray-700" : "bg-white"}`;
  const titleClass = `text-base font-semibold ${dark ? "text-gray-100" : "text-[#102A43]"}`;
  const textClass = `text-sm mb-1 ${dark ? "text-gray-300" : "text-[#486581]"}`;
  const strongClass = `font-medium ${dark ? "text-gray-100" : "text-[#102A43]"}`;
  const codeClass = `font-mono font-semibold ${dark ? "text-gray-100" : "text-[#102A43]"}`;
  const noteClass = `text-xs mb-4 ${dark ? "text-gray-400" : "text-[#829AB1]"}`;
  const warnClass = `text-xs mb-4 ${dark ? "text-red-400" : "text-red-500"}`;
  const cancelClass = `px-4 py-2 text-sm rounded-lg border ${dark ? "border-gray-600 text-gray-300 hover:bg-gray-700" : "border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"}`;
  const primaryClass =
    mode === "cancel"
      ? "px-4 py-2 text-sm rounded-lg bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-60"
      : "px-4 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-60";

  const title =
    mode === "cancel"
      ? "Cancel Booking"
      : mode === "removeRooms"
        ? "Remove Rooms from Booking"
        : "Delete Booking";

  const confirmLabel =
    mode === "cancel"
      ? busy
        ? "Cancelling…"
        : "Cancel Booking"
      : mode === "removeRooms"
        ? busy
          ? "Removing…"
          : "Remove Selected Rooms"
        : busy
          ? "Deleting…"
          : "Delete Permanently";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className={modalClass}>
        <div className="flex items-center justify-between mb-4">
          <h3 className={titleClass}>{title}</h3>
          <Button type="text" onClick={onClose} aria-label="Close">
            <MdClose size={14} />
          </Button>
        </div>

        <p className={textClass}>
          Booking <span className={codeClass}>{code}</span> for{" "}
          <span className={strongClass}>{guestName}</span>
          {rooms.length > 0 && (
            <>
              {" "}
              ·{" "}
              {rooms.map((r) => r.room_number).filter(Boolean).join(", ") || `${rooms.length} room(s)`}
            </>
          )}
        </p>

        {mode === "cancel" && (
          <>
            <p className={noteClass}>
              Cancellation keeps the booking record for reporting, sets status to{" "}
              <strong className={strongClass}>cancelled</strong>, and releases all linked rooms.
            </p>
            <label className={`block text-xs font-medium mb-1 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
              Reason (optional)
            </label>
            <Input.TextArea
              rows={2}
              value={cancellationReason}
              onChange={(e) => setCancellationReason(e.target.value)}
              placeholder="Guest requested change, payment issue…"
              className="mb-4"
            />
          </>
        )}

        {mode === "delete" && (
          <>
            <p className={noteClass}>
              <strong className={strongClass}>Delete</strong> soft-deletes the row and releases rooms. Use{" "}
              <strong className={strongClass}>Cancel</strong> instead when you need an auditable cancelled reservation.
            </p>
            <p className={warnClass}>Deleted bookings are hidden from lists but may remain in backups.</p>
          </>
        )}

        {mode === "removeRooms" && (
          <>
            <p className={noteClass}>
              Remove one or more rooms without cancelling the stay. At least one room must remain; detached rooms are
              released immediately.
            </p>
            <ul className={`space-y-2 mb-4 max-h-48 overflow-y-auto rounded-lg border p-2 ${dark ? "border-gray-600" : "border-[#D9E2EC]"}`}>
              {rooms.map((r) => {
                const id = Number(r.id);
                const checked = selectedRoomIds.includes(id);
                return (
                  <li key={id}>
                    <label className={`flex items-center gap-2 text-sm cursor-pointer ${dark ? "text-gray-200" : "text-[#486581]"}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRoom(id)}
                        className="accent-[#FF6B00]"
                      />
                      <span className={strongClass}>{r.room_number ?? `Room #${id}`}</span>
                      {r.room_type?.name ? (
                        <span className={noteClass}>{r.room_type.name}</span>
                      ) : null}
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <div className="flex justify-end gap-2">
          <Button onClick={onClose} className={cancelClass}>
            Close
          </Button>
          <Button onClick={handleConfirm} disabled={busy} className={primaryClass}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}