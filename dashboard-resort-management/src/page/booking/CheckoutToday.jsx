import { useState, useEffect, useCallback } from "react";
import { Table, Button, Tag, Space, Modal, message, Tooltip } from "antd";
import {
  LogoutOutlined,
  CheckCircleOutlined,
  DollarCircleOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { request } from "../../util/request";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import { useDarkMode } from "../../util/DarkModeContext";
import { asList, paginationFrom } from "../Room/roomHelpers";
import BookingDateFilterBar from "./components/BookingDateFilterBar";
import CollectPaymentModal from "../Payment/CollectPaymentModal";

dayjs.extend(utc);
dayjs.extend(timezone);
const RESORT_TZ = "Asia/Phnom_Penh";

const STATUS_STYLE = {
  checked_in: { color: "blue", label: "In House" },
  checked_out: { color: "orange", label: "Checked Out" },
  completed: { color: "green", label: "Completed" },
};

export default function CheckoutToday() {
  const dark = useDarkMode();
  const selectedBranchId = useBranchStore((state) => state.selectedBranchId);
  const [loading, setLoading] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [filterDate, setFilterDate] = useState(dayjs().tz(RESORT_TZ).format("YYYY-MM-DD"));
  const [filterMode, setFilterMode] = useState("day");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [total, setTotal] = useState(0);

  const [paymentBooking, setPaymentBooking] = useState(null);

  const fetchDepartures = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(perPage),
      });
      if (filterMode === "day") {
        params.set("checkout_on", filterDate);
      } else if (filterMode === "month") {
        params.set("checkout_month", String(dayjs(filterDate).month() + 1));
        params.set("checkout_year", String(dayjs(filterDate).year()));
      } else if (filterMode === "year") {
        params.set("checkout_year", String(dayjs(filterDate).year()));
      }

      const url = withBranchScope(`admin/bookings?${params.toString()}`, selectedBranchId);
      const res = await request(url, "get");
      if (res?.errors) {
        message.error(res.errors.message || "Failed to load departures list.");
        setBookings([]);
        setTotal(0);
        return;
      }
      const rows = asList(res);
      setBookings(rows);
      const meta = paginationFrom(res);
      setTotal(meta.total || rows.length);
    } catch {
      message.error("Failed to load departures list.");
      setBookings([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterMode, page, perPage, selectedBranchId]);

  useEffect(() => {
    fetchDepartures();
  }, [fetchDepartures]);

  useEffect(() => {
    setPage(1);
  }, [filterDate, filterMode, selectedBranchId]);

  const handleStatusTransition = async (booking, targetStatus) => {
    const isCheckout = targetStatus === "checked_out";
    const balanceDue = Number(booking.balance_due || 0);

    if (balanceDue > 0.009) {
      Modal.confirm({
        title: "Outstanding Balance Due",
        icon: <ExclamationCircleOutlined className="text-amber-500" />,
        content: `Guest has an unpaid balance of $${balanceDue.toFixed(2)}. Please collect payment before completing departure.`,
        okText: "Collect Payment",
        cancelText: "Cancel",
        onOk: () => setPaymentBooking(booking),
      });
      return;
    }

    Modal.confirm({
      title: isCheckout ? "Confirm Guest Check-Out" : "Complete Reservation",
      content: isCheckout
        ? `Are you sure you want to check out ${booking.booking_code}? Room(s) will be set to CLEANING status.`
        : `Mark ${booking.booking_code} as completed?`,
      okText: isCheckout ? "Check Out" : "Complete",
      onOk: async () => {
        const res = await request(`admin/bookings/${booking.id}/status`, "put", { status: targetStatus });
        if (res?.errors) {
          message.error(res.errors.message || "Failed to update booking status.");
          return;
        }
        message.success(
          isCheckout
            ? "Guest checked out. Room is now in CLEANING queue."
            : "Reservation completed successfully."
        );
        fetchDepartures();
      },
    });
  };

  const columns = [
    {
      title: "Booking Code",
      dataIndex: "booking_code",
      key: "code",
      render: (text) => <span className="font-mono font-medium text-blue-600">{text}</span>,
    },
    {
      title: "Guest",
      key: "guest",
      render: (_, r) => (
        <div>
          <div className="font-medium text-gray-800 dark:text-gray-200">{r.user?.name || "Guest"}</div>
          <div className="text-xs text-gray-400">{r.user?.phone || r.user?.email || "—"}</div>
        </div>
      ),
    },
    {
      title: "Room(s)",
      key: "rooms",
      render: (_, r) => (
        <Space wrap>
          {(r.rooms || []).map((rm) => (
            <Tag key={rm.id} color="purple">
              Room {rm.room_number}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: "Scheduled Departure",
      dataIndex: "check_out",
      key: "departure",
      render: (d) => (d ? dayjs(d).tz(RESORT_TZ).format("DD MMM YYYY · HH:mm") : "—"),
    },
    {
      title: "Folio Balance",
      key: "balance",
      render: (_, r) => {
        const bal = Number(r.balance_due || 0);
        return (
          <div>
            <div className={`font-semibold ${bal > 0.009 ? "text-amber-600" : "text-emerald-600"}`}>
              ${bal.toFixed(2)}
            </div>
            <div className="text-[11px] text-gray-400">Total: ${Number(r.total_amount || 0).toFixed(2)}</div>
          </div>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (st) => {
        const cfg = STATUS_STYLE[st] || { color: "default", label: st };
        return <Tag color={cfg.color}>{cfg.label}</Tag>;
      },
    },
    {
      title: "Actions",
      key: "actions",
      fixed: "right",
      width: 220,
      render: (_, r) => {
        const bal = Number(r.balance_due || 0);
        return (
          <Space size="small">
            {bal > 0.009 && (
              <Tooltip title="Settle Outstanding Balance">
                <Button
                  size="small"
                  icon={<DollarCircleOutlined />}
                  onClick={() => setPaymentBooking(r)}
                  className="text-amber-600 border-amber-300 hover:bg-amber-50"
                >
                  Pay
                </Button>
              </Tooltip>
            )}

            {r.status === "checked_in" && (
              <Button
                type="primary"
                size="small"
                icon={<LogoutOutlined />}
                onClick={() => handleStatusTransition(r, "checked_out")}
                className="bg-orange-500 hover:bg-orange-600"
              >
                Check Out
              </Button>
            )}

            {r.status === "checked_out" && (
              <Button
                type="primary"
                size="small"
                icon={<CheckCircleOutlined />}
                onClick={() => handleStatusTransition(r, "completed")}
                className="bg-emerald-600 hover:bg-emerald-700"
              >
                Complete
              </Button>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Check-out</h1>
          <p className="text-sm text-gray-500">
            Departures for: {dayjs(filterDate).format("DD MMMM YYYY")} ({filterMode.toUpperCase()} VIEW)
          </p>
        </div>

        <BookingDateFilterBar
          label="Departures Date"
          value={filterDate}
          onChange={(newDate, newMode) => {
            setFilterDate(newDate);
            setFilterMode(newMode);
            setPage(1);
          }}
        />
      </div>

      <Table
        columns={columns}
        dataSource={bookings}
        rowKey="id"
        loading={loading}
        scroll={{ x: 1000 }}
        pagination={{
          current: page,
          pageSize: perPage,
          total,
          showSizeChanger: true,
          pageSizeOptions: ["10", "15", "25", "50"],
          onChange: (p, ps) => {
            setPage(p);
            setPerPage(ps);
          },
        }}
        className="bg-white dark:bg-slate-800 rounded-lg shadow-sm"
      />

      {paymentBooking && (
        <CollectPaymentModal
          booking={paymentBooking}
          dark={dark}
          onClose={() => setPaymentBooking(null)}
          onSaved={() => {
            setPaymentBooking(null);
            fetchDepartures();
          }}
        />
      )}
    </div>
  );
}