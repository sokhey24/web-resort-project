import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Descriptions, Drawer, Skeleton, Tag } from "antd";
import { request } from "../../util/request";
import { fmtAmt } from "../Payment/paymentHelpers";
import { fmtDateTime } from "../../util/fmtDateTime";
import { formatBookingStatus } from "./bookingFormUtils";
import usePermission from "../../util/usePermission";

export default function BookingDetailModal({
  bookingId,
  open,
  onClose,
  dark,
  onOpenFolio,
  onEdit,
}) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const { can, canAny, isAdmin } = usePermission();
  const canEditBooking =
    isAdmin || can("bookings.update") || canAny("resort.bookings.update", "admin.resorts.update");
  const canAccessFolio =
    isAdmin || canAny("bookings.view", "folios.view", "resort.bookings.view", "resort.invoices.view");
  const navigate = useNavigate();
  const [drawerWidth, setDrawerWidth] = useState(520);

  useEffect(() => {
    const syncWidth = () => {
      setDrawerWidth(typeof window !== "undefined" && window.innerWidth > 1440 ? 640 : 520);
    };
    syncWidth();
    window.addEventListener("resize", syncWidth);
    return () => window.removeEventListener("resize", syncWidth);
  }, []);

  useEffect(() => {
    if (!open || !bookingId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    request(`admin/bookings/${bookingId}`, "get").then((res) => {
      setLoading(false);
      if (res?.errors) {
        setDetail(null);
        return;
      }
      setDetail(res?.data ?? res);
    });
  }, [open, bookingId]);

  const booking = detail;
  const sub = dark ? "text-gray-400" : "text-[#486581]";

  return (
    <Drawer
      title={booking?.booking_code ? `Booking ${booking.booking_code}` : "Booking details"}
      open={open}
      onClose={onClose}
      width={drawerWidth}
      destroyOnHidden
      footer={
        booking && !loading ? (
          <div className="flex flex-wrap justify-end gap-2">
            {booking?.status === "confirmed" && (
              <Button
                size="small"
                className="bg-teal-600 text-white hover:!bg-teal-700 border-0"
                onClick={() => {
                  onClose();
                  const code = booking.booking_code ?? "";
                  navigate(code ? `/booking/checkin?search=${encodeURIComponent(code)}` : "/booking/checkin");
                }}
              >
                Go to Check-in
              </Button>
            )}
            {booking?.status === "checked_in" && (
              <Button
                size="small"
                className="bg-amber-600 text-white hover:!bg-amber-700 border-0"
                onClick={() => {
                  onClose();
                  const code = booking.booking_code ?? "";
                  navigate(code ? `/booking/checkout?search=${encodeURIComponent(code)}` : "/booking/checkout");
                }}
              >
                Go to Check-out
              </Button>
            )}
            {onEdit && canEditBooking && (
              <Button onClick={() => onEdit(booking)}>Edit Booking</Button>
            )}
            {onOpenFolio && canAccessFolio && (
              <Button type="primary" className="!bg-[#FF6B00] hover:!bg-[#e05e00]" onClick={() => onOpenFolio(booking)}>
                Guest Folio
              </Button>
            )}
          </div>
        ) : null
      }
    >
      {loading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : !booking ? (
        <p className={sub}>Unable to load booking.</p>
      ) : (
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="Status">
            <Tag>{formatBookingStatus(booking.status)}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Guest">
            {booking.user?.name ?? "—"}
          </Descriptions.Item>
          <Descriptions.Item label="Email">{booking.user?.email ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Phone">{booking.user?.phone ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Check-in">{fmtDateTime(booking.check_in)}</Descriptions.Item>
          <Descriptions.Item label="Check-out">{fmtDateTime(booking.check_out)}</Descriptions.Item>
          <Descriptions.Item label="Rooms">
            {(booking.rooms ?? []).map((r) => r.room_number).filter(Boolean).join(", ") || "—"}
          </Descriptions.Item>
          <Descriptions.Item label="Resort">{booking.resort?.name ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Branch">{booking.branch?.name ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Total">{fmtAmt(booking.total_amount)}</Descriptions.Item>
          <Descriptions.Item label="Balance due">
            <span className={Number(booking.balance_due) > 0 ? "text-amber-600 font-semibold" : "text-green-600"}>
              {fmtAmt(booking.balance_due)}
            </span>
          </Descriptions.Item>
          <Descriptions.Item label="Notes">{booking.special_requests || "—"}</Descriptions.Item>
        </Descriptions>
      )}
    </Drawer>
  );
}