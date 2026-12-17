import RoomRowActions from "./RoomRowActions.jsx";
import { RoomStatusBadge } from "./RoomStatus.jsx";
import { PriceWithDiscount } from "./RoomPrice.jsx";
import {
  effectiveDiscountPercent,
  formatPercent,
  primaryRoomImage,
  roomPageTitleClass,
  roomCellTextClass,
  roomCellMutedClass,
  roomTableHeadClass,
  roomTableHeaderTextClass,
  roomTableBodyClass,
  roomRowHoverClass,
  roomMutedSurfaceClass,
  roomPriceAccentClass,
} from "./roomHelpers";

export default function RoomList({
  rooms,
  dark,
  startIndex = 0,
  canEdit,
  canDelete,
  onView,
  onEdit,
  onDelete,
}) {
  const titleCls = roomPageTitleClass(dark);
  const cellText = roomCellTextClass(dark);
  const cellMuted = roomCellMutedClass();
  const thead = roomTableHeadClass(dark);
  const thText = roomTableHeaderTextClass(dark);
  const tbody = roomTableBodyClass(dark);
  const divider = dark ? "divide-brand-border-dark" : "divide-gray-200";
  const rowHover = roomRowHoverClass(dark);

  // Frozen Action column: needs opaque backgrounds so scrolled content never shows through.
  const stickyShadow = dark
    ? "shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.35)]"
    : "shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]";
  const stickyHeadBg = dark ? "bg-gray-700" : "bg-brand-surface-light";
  const stickyCellBg = dark
    ? "bg-brand-card-dark group-hover:bg-gray-700"
    : "bg-brand-card-light group-hover:bg-brand-surface-light";

  const columns = [
    "No.",
    "Room Number",
    "Primary Image",
    "Room Type",
    "Resort",
    "Branch",
    "Floor",
    "View",
    "Price/Night",
    "Discount",
    "Status",
    "Action",
  ];

  return (
    <div className="overflow-x-auto">
      <table className={`min-w-full divide-y ${divider}`}>
        <thead className={thead}>
          <tr>
            {columns.map((h) => (
              <th
                key={h}
                className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider whitespace-nowrap ${thText} ${h === "No." ? "w-12" : ""} ${h === "Action" ? `text-center min-w-[240px] sticky right-0 z-10 ${stickyHeadBg} ${stickyShadow}` : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={`${tbody} divide-y`}>
          {rooms.map((room, idx) => {
            const src = primaryRoomImage(room);
            return (
              <tr key={room.id} className={`group transition-colors ${rowHover}`}>
                <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>{startIndex + idx + 1}</td>
                <td className={`px-4 py-4 text-sm font-semibold whitespace-nowrap ${titleCls}`}>
                  {room.room_number}
                </td>
                <td className="px-4 py-4">
                  {src ? (
                    <img
                      src={src}
                      alt={`Room ${room.room_number}`}
                      className="w-14 h-10 rounded-md object-cover"
                    />
                  ) : (
                    <div className={`w-14 h-10 rounded-md flex items-center justify-center text-[10px] ${roomMutedSurfaceClass(dark)}`}>
                      None
                    </div>
                  )}
                </td>
                <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{room.room_type?.name || "—"}</td>
                <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{room.resort?.name || "—"}</td>
                <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{room.branch?.name || "—"}</td>
                <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>{room.floor || "—"}</td>
                <td className={`px-4 py-4 text-sm max-w-[140px] truncate ${cellText}`} title={room.view || ""}>
                  {room.view || "—"}
                </td>
                <td className={`px-4 py-4 text-sm whitespace-nowrap ${roomPriceAccentClass()}`}>
                  <PriceWithDiscount
                    room={room}
                    percent={room.effective_discount_percent ?? effectiveDiscountPercent(room)}
                    dark={dark}
                  />
                </td>
                <td className={`px-4 py-4 text-sm whitespace-nowrap ${cellText}`}>
                  {(room.effective_discount_percent ?? effectiveDiscountPercent(room)) > 0
                    ? `${formatPercent(room.effective_discount_percent ?? effectiveDiscountPercent(room))}%${room.discount_percent == null ? " (type)" : ""}`
                    : "—"}
                </td>
                <td className="px-4 py-4 whitespace-nowrap">
                  <RoomStatusBadge status={room.status} dark={dark} />
                </td>
                <td className={`px-4 py-3 text-center whitespace-nowrap min-w-[240px] align-middle sticky right-0 z-10 transition-colors ${stickyCellBg} ${stickyShadow}`}>
                  <RoomRowActions
                    room={room}
                    dark={dark}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onView={onView}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
