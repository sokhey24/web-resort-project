import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { message, Button, Skeleton, Tag } from "antd";
import { MdSearch, MdLogin, MdDelete, MdVisibility } from "react-icons/md";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { fmtAmt } from "../Payment/paymentHelpers";
import { request } from "../../util/request";
import { withBranchScope } from "../../util/withBranchScope";
import { useBranchStore } from "../../store/useBranchStore";
import { useDarkMode } from "../../util/DarkModeContext";
import ConfirmDialog from "../../components/ConfirmDialog";
import { fmtDateTime } from "../../util/fmtDateTime";
import { asList } from "../Room/roomHelpers";
import usePermission from "../../util/usePermission";
import BookingDeleteModal from "./BookingDeleteModal";
import BookingDateFilterBar from "./components/BookingDateFilterBar";
import { hasOutstandingBalance } from "./bookingLifecycle";

dayjs.extend(utc);
dayjs.extend(timezone);

const RESORT_TZ = "Asia/Phnom_Penh";
const PAGE_SIZE = 8;

function deskQueryParams(filterDate, filterMode) {
  const params = new URLSearchParams({ per_page: "50" });
  const anchor = dayjs.tz(filterDate, RESORT_TZ);
  if (filterMode === "day") {
    params.set("checkin_on", filterDate);
  } else if (filterMode === "month") {
    params.set("checkin_month", String(anchor.month() + 1));
    params.set("checkin_year", String(anchor.year()));
  } else if (filterMode === "year") {
    params.set("checkin_year", String(anchor.year()));
  }
  return params;
}

const STATUS_STYLE = {
  pending:     { dot: "bg-yellow-500", light: "bg-yellow-50 text-yellow-700 ring-yellow-200", dark: "bg-yellow-900/40 text-yellow-400 ring-yellow-700" },
  confirmed:   { dot: "bg-green-500",  light: "bg-green-50 text-green-700 ring-green-200",    dark: "bg-green-900/40 text-green-400 ring-green-700"   },
  checked_in:  { dot: "bg-blue-500",   light: "bg-blue-50 text-blue-700 ring-blue-200",       dark: "bg-blue-900/40 text-blue-400 ring-blue-700"     },
  cancelled:   { dot: "bg-red-500",    light: "bg-red-50 text-red-700 ring-red-200",           dark: "bg-red-900/40 text-red-400 ring-red-700"         },
};

function BadgeWithDot({ status, dark }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status?.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
    </span>
  );
}

export default function CheckinToday() {
  const dark = useDarkMode();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [bookings, setBookings] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState(() => searchParams.get("search") ?? "");
  const [page,     setPage]     = useState(1);
  const [confirm, setConfirm] = useState(null);
  const [filterDate, setFilterDate] = useState(() => dayjs().tz(RESORT_TZ).format("YYYY-MM-DD"));
  const [filterMode, setFilterMode] = useState("day");

  useEffect(() => {
    const q = searchParams.get("search");
    if (q) setSearch(q);
  }, [searchParams]);
  const [deleteBooking, setDeleteBooking] = useState(null);
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const { can, isAdmin } = usePermission();
  const canDeleteBooking = isAdmin || can("bookings.delete");

  const fetchArrivals = useCallback(async () => {
    setLoading(true);
    try {
      let allBookings = [];
      let currentPage = 1;
      let lastPage = 1;

      do {
        const params = deskQueryParams(filterDate, filterMode);
        params.set("page", String(currentPage));
        const url = withBranchScope(`admin/bookings?${params.toString()}`, selectedBranchId);
        const res = await request(url, "get");
        if (res?.errors) break;

        const pageData = asList(res);
        allBookings = [...allBookings, ...pageData];

        lastPage = res?.meta?.last_page ?? res?.last_page ?? 1;
        currentPage += 1;
      } while (currentPage <= lastPage && currentPage <= 40);

      if (lastPage > 40) {
        message.warning("High arrival volume: Showing first 2,000 matches. Narrow the date or branch.");
      }

      setBookings(allBookings);
    } catch {
      message.error("Failed to load arrivals list.");
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterMode, selectedBranchId]);

  useEffect(() => {
    fetchArrivals();
  }, [fetchArrivals]);

  const handleConfirmCheckin = async () => {
    if (!confirm || confirm.type !== "checkin") return;
    setConfirm((c) => ({ ...c, loading: true }));
    const res = await request(`admin/bookings/${confirm.booking.id}/status`, "put", { status: "checked_in" });
    setConfirm(null);
    if (res?.errors) {
      message.error(res.errors.message ?? res.errors.status?.[0] ?? "Failed");
      return;
    }
    message.success("Checked in successfully");
    fetchArrivals();
  };

  const openBookingView = (booking) => {
    const q = booking.booking_code ?? String(booking.id);
    navigate(`/booking/bookings?search=${encodeURIComponent(q)}`);
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return bookings.filter(b =>
      !q ||
      b.user?.name?.toLowerCase().includes(q) ||
      b.booking_code?.toLowerCase().includes(q) ||
      b.rooms?.some(r => String(r.room_number).toLowerCase().includes(q)) ||
      b.check_in?.includes(q) ||
      b.status?.includes(q)
    );
  }, [bookings, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const arriving   = bookings.filter(b => b.status === "pending" || b.status === "confirmed").length;
  const inHouse    = bookings.filter(b => b.status === "checked_in").length;

  const card      = dark ? "bg-gray-800 border-gray-700"  : "bg-white border-[#D9E2EC]";
  const cardHdr   = dark ? "border-gray-700"               : "border-[#D9E2EC]";
  const titleCls  = dark ? "text-gray-100"                 : "text-[#102A43]";
  const subText   = dark ? "text-gray-400"                 : "text-[#829AB1]";
  const thead     = dark ? "bg-gray-700/60"                : "bg-[#F5F8FC]";
  const thText    = dark ? "text-gray-400"                 : "text-[#829AB1]";
  const tbody     = dark ? "bg-gray-800 divide-gray-700"   : "bg-white divide-gray-100";
  const rowHover  = dark ? "hover:bg-gray-700/50"          : "hover:bg-[#F5F8FC]";
  const cellText  = dark ? "text-gray-300"                 : "text-[#486581]";
  const cellMuted = dark ? "text-[#829AB1]"                 : "text-[#829AB1]";
  const divider   = dark ? "divide-gray-700"               : "divide-gray-200";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48";
  const arrivalsSubtitle = useMemo(() => {
    const anchor = dayjs.tz(filterDate, RESORT_TZ);
    const dateLabel =
      filterMode === "month"
        ? anchor.format("MMMM YYYY")
        : filterMode === "year"
          ? anchor.format("YYYY")
          : anchor.format("DD MMMM YYYY");
    return `Arrivals for: ${dateLabel} (${filterMode.toUpperCase()} VIEW)`;
  }, [filterDate, filterMode]);

  const pageBtn   = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className={`text-2xl font-bold ${dark ? "text-white" : "text-gray-900"}`}>Check-in</h1>
          <p className={`text-sm ${subText}`}>{arrivalsSubtitle}</p>
        </div>
        <BookingDateFilterBar
          label="Arrivals Date"
          value={filterDate}
          onChange={(newDate, newMode) => {
            setFilterDate(newDate);
            setFilterMode(newMode);
            setPage(1);
          }}
        />
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: "Total Check-ins", value: bookings.length, color: "#1677ff" },
          { label: "Checked In",            value: inHouse,        color: "#52c41a" },
          { label: "Arriving",              value: arriving,        color: "#faad14" },
        ].map(s => (
          <div key={s.label} className={`rounded-xl border p-4 ${card}`}>
            <p className={`text-xs font-medium uppercase tracking-wide mb-1 ${subText}`}>{s.label}</p>
            <p className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
        <div className={`px-6 py-4 border-b flex flex-col gap-3 ${cardHdr}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`text-[18px] font-semibold ${titleCls}`}>Arrivals list</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-blue-50 text-blue-700 ring-blue-200"}`}>
              {filtered.length} records
            </span>
          </div>
          <div className="flex justify-end">
            <div className="relative">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg text-gray-400`} />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search guest, room…" className={searchCls} />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={`min-w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                {["No.", "Guest", "Room", "Check-in", "Check-out", "Balance", "Status", "Action"].map(h => (
                  <th key={h} className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText} ${h === "No." ? "w-12 px-4" : ""} ${h === "Action" ? "text-center whitespace-nowrap min-w-[210px]" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {loading ? (
                <tr aria-busy="true">
                  <td colSpan={8} className="p-6 min-h-[280px] align-top">
                    <Skeleton
                      active
                      title={false}
                      paragraph={{ rows: 5, width: ["100%", "90%", "95%", "85%", "90%"] }}
                    />
                  </td>
                </tr>
              ) : pageItems.length === 0 ? (
                <tr><td colSpan={8} className={`py-16 text-center text-sm ${subText}`}>No check-ins found</td></tr>
              ) : pageItems.map((b, idx) => (
                <tr key={b.id} className={`transition-colors ${rowHover}`}>
                  <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>{(page - 1) * PAGE_SIZE + idx + 1}</td>
                  <td className={`px-6 py-4 text-sm font-medium ${titleCls}`}>{b.user?.name ?? "—"}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>
                    {b.rooms?.length ? (
                      <div className="flex flex-wrap gap-1">
                        {b.rooms.map((r) => (
                          <span
                            key={r.id ?? r.room_number}
                            className={`inline-block px-1.5 py-0.5 rounded text-xs font-semibold ${
                              dark ? "bg-gray-700 text-gray-200" : "bg-[#E8EEF5] text-[#102A43]"
                            }`}
                          >
                            {r.room_number}
                          </span>
                        ))}
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>{fmtDateTime(b.check_in)}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>{fmtDateTime(b.check_out)}</td>
                  <td className={`px-6 py-4 text-sm font-medium ${hasOutstandingBalance(b) ? "text-amber-600" : "text-green-600"}`}>
                    {fmtAmt(b.balance_due)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap"><BadgeWithDot status={b.status} dark={dark} /></td>
                  <td className="px-4 py-3 text-center whitespace-nowrap min-w-[210px] align-middle">
                    <div className="flex items-center justify-center gap-1.5 flex-nowrap">
                      {b.status === "checked_in" ? (
                        <>
                          <Tag color="green" className="!m-0">Checked In</Tag>
                          <Button
                            type="button"
                            onClick={() => openBookingView(b)}
                            className={`shrink-0 inline-flex items-center gap-1 !border-0 !shadow-none h-auto py-1 px-2.5 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-gray-700/60 text-gray-200 hover:bg-gray-700" : "bg-[#F5F8FC] text-[#486581] hover:bg-[#E8EEF5]"}`}
                          >
                            <MdVisibility size={14} /> View
                          </Button>
                        </>
                      ) : ["pending", "confirmed"].includes(b.status) ? (
                        <Button
                          type="button"
                          onClick={() => setConfirm({ booking: b, type: "checkin", loading: false })}
                          className={`shrink-0 inline-flex items-center gap-1 !border-0 !shadow-none h-auto py-1 px-2.5 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-teal-900/40 text-teal-400 hover:bg-teal-900/70" : "bg-teal-50 text-teal-700 hover:bg-teal-100"}`}
                        >
                          <MdLogin size={14} /> Check In
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          onClick={() => openBookingView(b)}
                          className={`shrink-0 inline-flex items-center gap-1 !border-0 !shadow-none h-auto py-1 px-2.5 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-gray-700/60 text-gray-200 hover:bg-gray-700" : "bg-[#F5F8FC] text-[#486581] hover:bg-[#E8EEF5]"}`}
                        >
                          <MdVisibility size={14} /> View
                        </Button>
                      )}
                      {canDeleteBooking && (
                        <Button onClick={() => setDeleteBooking(b)}
                          className={`shrink-0 inline-flex items-center gap-1 !border-0 !shadow-none h-auto py-1 px-2.5 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-red-900/40 text-red-400 hover:bg-red-900/70" : "bg-red-50 text-red-600 hover:bg-red-100"}`}>
                          <MdDelete size={14} /> Delete
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={`px-6 py-3 border-t flex items-center justify-between text-sm ${cardHdr} ${subText}`}>
          <span>Page {page} of {totalPages} · {filtered.length} records</span>
          <div className="flex items-center gap-1">
            <Button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className={pageBtn}>Previous</Button>
            {(() => {
              const windowSize = 5;
              let start = Math.max(1, page - Math.floor(windowSize / 2));
              let end = Math.min(totalPages, start + windowSize - 1);
              if (end - start + 1 < windowSize) {
                start = Math.max(1, end - windowSize + 1);
              }
              const pages = [];
              for (let i = start; i <= end; i++) pages.push(i);

              return (
                <div className="flex items-center gap-1">
                  {start > 1 && (
                    <>
                      <Button size="small" onClick={() => setPage(1)} className={pageBtn}>1</Button>
                      {start > 2 && <span className="px-1 text-xs opacity-50">…</span>}
                    </>
                  )}
                  {pages.map((p) => (
                    <Button
                      key={p}
                      size="small"
                      onClick={() => setPage(p)}
                      className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                        page === p
                          ? "bg-[#FF6B00] text-white !border-0"
                          : dark
                            ? "hover:bg-gray-700 text-gray-300 border-gray-700"
                            : "hover:bg-[#F5F8FC] text-[#486581] border-gray-200"
                      }`}
                    >
                      {p}
                    </Button>
                  ))}
                  {end < totalPages && (
                    <>
                      {end < totalPages - 1 && <span className="px-1 text-xs opacity-50">…</span>}
                      <Button size="small" onClick={() => setPage(totalPages)} className={pageBtn}>{totalPages}</Button>
                    </>
                  )}
                </div>
              );
            })()}
            <Button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={pageBtn}>Next</Button>
          </div>
        </div>
      </div>

      {confirm?.type === "checkin" && (() => {
        const name = confirm.booking.user?.name ?? "this guest";
        const code = confirm.booking.booking_code ?? `BK-${confirm.booking.id}`;
        const roomList = Array.isArray(confirm.booking.rooms) ? confirm.booking.rooms : [];
        const maintenanceRooms = roomList.filter((r) => r.status === "maintenance");
        const cleaningRooms = roomList.filter((r) => r.status === "cleaning");
        const hasMaintenanceRoom = maintenanceRooms.length > 0;
        const hasCleaningRoom = cleaningRooms.length > 0;

        const maintenanceAlertClass = dark
          ? "mb-4 p-3 bg-red-950/50 border border-red-800 rounded-lg text-red-200 text-sm flex items-start gap-2"
          : "mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm flex items-start gap-2";
        const cleaningAlertClass = dark
          ? "mb-4 p-3 bg-amber-950/40 border border-amber-800 rounded-lg text-amber-100 text-sm flex items-start gap-2"
          : "mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm flex items-start gap-2";

        return (
          <ConfirmDialog
            open
            dark={dark}
            title={
              hasMaintenanceRoom
                ? "Check-in Blocked: Room in Maintenance"
                : hasCleaningRoom
                  ? "Confirm Check-in — Housekeeping"
                  : "Confirm Check-in"
            }
            message={(
              <div>
                {hasMaintenanceRoom && (
                  <div className={maintenanceAlertClass}>
                    <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" aria-hidden />
                    <div>
                      <p className="font-semibold">Room under maintenance</p>
                      <p>
                        Room(s) {maintenanceRooms.map((r) => r.room_number).join(", ")} are under maintenance.
                        Check-in cannot proceed until maintenance is resolved.
                      </p>
                    </div>
                  </div>
                )}

                {hasCleaningRoom && !hasMaintenanceRoom && (
                  <div className={cleaningAlertClass}>
                    <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" aria-hidden />
                    <div>
                      <p className="font-semibold">Housekeeping in progress</p>
                      <p>
                        Assigned room(s) ({cleaningRooms.map((r) => r.room_number).join(", ")}) are in{" "}
                        <strong>CLEANING</strong> status. Verify with Housekeeping that the room is inspected and
                        guest-ready before handing over the keys.
                      </p>
                    </div>
                  </div>
                )}

                <p className={hasMaintenanceRoom || hasCleaningRoom ? "mt-1" : ""}>
                  {hasMaintenanceRoom
                    ? `Booking ${code} for ${name} cannot be checked in yet.`
                    : `Are you sure you want to check in booking ${code} for ${name}?`}
                </p>
              </div>
            )}
            sub={
              hasMaintenanceRoom
                ? "Assign another room or clear maintenance before proceeding."
                : hasCleaningRoom
                  ? "You may proceed after confirming the room is guest-ready."
                  : "Room will be marked as occupied."
            }
            confirmText={
              hasMaintenanceRoom
                ? "Blocked"
                : hasCleaningRoom
                  ? "Yes, Check In (Cleaning)"
                  : "Yes, Check In"
            }
            danger={hasMaintenanceRoom}
            disabled={hasMaintenanceRoom}
            loading={confirm.loading}
            onConfirm={hasMaintenanceRoom ? undefined : handleConfirmCheckin}
            onCancel={() => setConfirm(null)}
          />
        );
      })()}

      {deleteBooking && (
        <BookingDeleteModal
          booking={deleteBooking}
          mode="delete"
          onClose={() => setDeleteBooking(null)}
          onDone={() => {
            setDeleteBooking(null);
            fetchArrivals();
          }}
          dark={dark}
        />
      )}
    </div>
  );
}