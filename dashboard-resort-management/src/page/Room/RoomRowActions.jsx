import { Button } from "antd";
import { MdDelete, MdEdit, MdVisibility } from "react-icons/md";
import { tableActionClass } from "./roomHelpers.js";

/** Row-level view/edit/delete controls for the room list. Triggers callbacks only. */
export default function RoomRowActions({
  room,
  dark,
  canEdit = true,
  canDelete = true,
  onView,
  onEdit,
  onDelete,
}) {
  return (
    <div className="flex items-center justify-center gap-1.5 flex-nowrap">
      <Button type="text" className={tableActionClass(dark, "primary")} onClick={() => onView?.(room)}>
        <MdVisibility size={14} /> View
      </Button>
      {canEdit && (
        <Button type="text" className={tableActionClass(dark, "edit")} onClick={() => onEdit?.(room)}>
          <MdEdit size={14} /> Edit
        </Button>
      )}
      {canDelete && (
        <Button type="text" className={tableActionClass(dark, "danger")} onClick={() => onDelete?.(room)}>
          <MdDelete size={14} /> Delete
        </Button>
      )}
    </div>
  );
}
