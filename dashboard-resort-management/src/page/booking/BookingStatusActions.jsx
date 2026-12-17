import { useMemo } from "react";
import { Dropdown, Button, Tooltip } from "antd";
import {
  EyeOutlined,
  FileTextOutlined,
  MoreOutlined,
  EditOutlined,
  AppstoreOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import { canCancelBooking, canDeleteBooking, canRemoveRoomsFromBooking } from "./BookingDeleteModal";

function bookingPaidTotal(booking) {
  if (booking?.paid_amount != null && Number(booking.paid_amount) > 0.009) {
    return Number(booking.paid_amount);
  }
  if (booking?.deposit_amount != null && Number(booking.deposit_amount) > 0.009) {
    return Number(booking.deposit_amount);
  }
  const payments = Array.isArray(booking?.payments) ? booking.payments : [];
  return payments.reduce((sum, p) => {
    if (!["paid", "partially_refunded"].includes(p?.status)) return sum;
    return sum + Number(p.paid_amount ?? 0);
  }, 0);
}

/** Compact row actions: View + Folio icons, overflow in More menu. */
export default function BookingStatusActions({
  booking,
  dark,
  canEditBooking = false,
  canCancelBooking: mayCancel = false,
  canDeleteBooking: mayDelete = false,
  canViewFolio = false,
  onEdit,
  onCancel,
  onDelete,
  onRemoveRooms,
  onFolio,
  onView,
}) {
  const status = booking?.status;
  const showView = Boolean(onView);
  const showFolio =
    canViewFolio &&
    onFolio &&
    ["confirmed", "checked_in", "checked_out", "completed"].includes(status);
  const canEdit = Boolean(canEditBooking && onEdit);
  const isMultiRoom = canRemoveRoomsFromBooking(booking);
  const canCancel =
    mayCancel && onCancel && canCancelBooking(status) && !["cancelled", "checked_out", "completed"].includes(status);
  const canDelete =
    mayDelete && onDelete && canDeleteBooking(status) && !["checked_in", "completed"].includes(status);
  const isBlockedBySettlement = bookingPaidTotal(booking) > 0.009;

  const menuItems = useMemo(() => {
    const items = [];

    if (canEdit) {
      items.push({
        key: "edit",
        label: "Edit Booking",
        icon: <EditOutlined />,
      });
    }

    if (canEdit && isMultiRoom && (status === "pending" || status === "confirmed")) {
      items.push({
        key: "rooms",
        label: "Manage Rooms",
        icon: <AppstoreOutlined />,
      });
    }

    if (canCancel) {
      items.push({
        key: "cancel",
        label: "Cancel Booking",
        icon: <CloseCircleOutlined className="text-amber-500" />,
      });
    }

    if (canDelete) {
      items.push({ type: "divider" });
      items.push({
        key: "delete",
        label: isBlockedBySettlement ? "Delete (Blocked: Has Payments)" : "Delete Booking",
        icon: <DeleteOutlined />,
        danger: true,
        disabled: isBlockedBySettlement,
      });
    }

    return items;
  }, [canEdit, isMultiRoom, status, canCancel, canDelete, isBlockedBySettlement]);

  const onMenuClick = ({ key }) => {
    if (key === "edit") onEdit?.(booking);
    else if (key === "rooms") onRemoveRooms?.(booking);
    else if (key === "cancel") onCancel?.(booking);
    else if (key === "delete" && !isBlockedBySettlement) onDelete?.(booking);
  };

  const hasActions = showView || showFolio || menuItems.length > 0;

  if (!hasActions) {
    return <span className={`text-xs ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>—</span>;
  }

  return (
    <div className="flex items-center justify-end gap-1 whitespace-nowrap w-[140px] max-w-[140px] shrink-0">
      {showView && (
        <Tooltip title="View Details">
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => onView(booking)}
            aria-label="View booking"
            className="!px-1.5 text-gray-600 hover:text-blue-600 hover:bg-blue-50 dark:text-gray-300 dark:hover:bg-slate-800"
          />
        </Tooltip>
      )}

      {showFolio && (
        <Tooltip title="Guest Folio / Billing">
          <Button
            type="text"
            size="small"
            icon={<FileTextOutlined />}
            onClick={() => onFolio(booking)}
            aria-label="Open folio"
            className="!px-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-slate-800"
          />
        </Tooltip>
      )}

      {menuItems.length > 0 && (
        <Dropdown menu={{ items: menuItems, onClick: onMenuClick }} trigger={["click"]} placement="bottomRight">
          <Button
            type="text"
            size="small"
            icon={<MoreOutlined className="text-base" />}
            aria-label="More booking actions"
            className="!px-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-slate-800"
          />
        </Dropdown>
      )}
    </div>
  );
}