import { useCallback, useEffect, useMemo, useState } from "react";
import { MdSearch, MdAdd } from "react-icons/md";
import { useDarkMode } from "../../util/DarkModeContext";
import { Button, DatePicker, Modal, Radio, Select, Tag, message } from "antd";
import dayjs from "dayjs";
import usePermission from "../../util/usePermission";
import { request } from "../../util/request";
import { asList } from "../../util/asList";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import QuickWalkInModal from "./QuickWalkInModal";
import {
  DINNER_SLOTS,
  cellReservations,
  conflictReservationIds,
  groupTablesByZone,
  guestLabel,
  paxLabel,
  reservationsForMatrixDay,
} from "./tableReservationMatrix";

const { Option } = Select;
const PAGE_SIZE = 8;
const SLOT_W = 108;
const TABLE_W = 160;

const STATUS_STYLE = {
  pending: { dot: "bg-yellow-500", light: "bg-yellow-50 text-yellow-700 ring-yellow-200", dark: "bg-yellow-900/40 text-yellow-400 ring-yellow-700" },
  confirmed: { dot: "bg-blue-500", light: "bg-blue-50 text-blue-700 ring-blue-200", dark: "bg-blue-900/40 text-blue-400 ring-blue-700" },
  seated: { dot: "bg-indigo-500", light: "bg-indigo-50 text-indigo-700 ring-indigo-200", dark: "bg-indigo-900/40 text-indigo-400 ring-indigo-700" },
  completed: { dot: "bg-green-500", light: "bg-green-50 text-green-700 ring-green-200", dark: "bg-green-900/40 text-green-400 ring-green-700" },
  cancelled: { dot: "bg-red-500", light: "bg-red-50 text-red-700 ring-red-200", dark: "bg-red-900/40 text-red-400 ring-red-700" },
};

const STATUS_TAG_COLOR = {
  pending: "gold",
  confirmed: "blue",
  seated: "purple",
  completed: "green",
  cancelled: "red",
};

const STATUS_OPTIONS = ["pending", "confirmed", "seated", "completed", "cancelled"];

function BadgeWithDot({ status, dark }) {
  const key = String(status || "pending").toLowerCase();
  const s = STATUS_STYLE[key] ?? STATUS_STYLE.pending;
  const label = key.charAt(0).toUpperCase() + key.slice(1);
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {label}
    </span>
  );
}

function mapRow(row) {
  return {
    id: row.id,
    guest: row.guest_name || row.user?.name || "Guest",
    table: row.table?.table_number || row.restaurant_table?.table_number || "—",
    branch: row.branch?.name || "—",
    date: row.reserved_at ? String(row.reserved_at).slice(0, 10) : "—",
    time: row.reserved_at ? String(row.reserved_at).slice(11, 16) : "—",
    guests: row.guests ?? row.guest_count ?? "—",
    status: row.status || "pending",
    raw: row,
  };
}

function TimeSlotMatrix({
  dark,
  tables,
  reservationsRaw,
  matrixDate,
  loading,
  cellBorder,
  titleCls,
  subText,
  gridHead,
}) {
  const dayIso = matrixDate.format("YYYY-MM-DD");
  const dayReservations = useMemo(
    () => reservationsForMatrixDay(reservationsRaw, dayIso),
    [reservationsRaw, dayIso],
  );
  const conflicts = useMemo(() => conflictReservationIds(dayReservations), [dayReservations]);
  const grouped = useMemo(() => groupTablesByZone(tables), [tables]);

  if (loading) {
    return <p className={`p-8 text-center text-sm ${subText}`}>Loading matrix…</p>;
  }

  if (grouped.length === 0) {
    return <p className={`p-8 text-center text-sm ${subText}`}>No restaurant tables for this branch.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: TABLE_W + DINNER_SLOTS.length * SLOT_W }}>
        <div className={`flex sticky top-0 z-10 border-b ${cellBorder} ${gridHead}`}>
          <div className="shrink-0 px-3 py-2 text-xs font-semibold uppercase" style={{ width: TABLE_W }}>
            Table
          </div>
          {DINNER_SLOTS.map((slot) => (
            <div
              key={slot}
              className={`shrink-0 text-center py-2 text-xs font-semibold border-l ${cellBorder}`}
              style={{ width: SLOT_W }}
            >
              {slot}
            </div>
          ))}
        </div>

        {grouped.map(({ zone, tables: zoneTables }) => (
          <div key={zone}>
            <div className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wide border-b ${cellBorder} ${dark ? "bg-gray-800 text-gray-300" : "bg-[#FFF8F0] text-[#102A43]"}`}>
              {zone}
            </div>
            {zoneTables.map((table) => (
              <div key={table.id} className={`flex border-b ${cellBorder} min-h-[72px]`}>
                <div className="shrink-0 px-3 py-2 flex flex-col justify-center" style={{ width: TABLE_W }}>
                  <span className={`text-sm font-semibold ${titleCls}`}>{table.table_number}</span>
                  <span className={`text-[10px] ${subText}`}>{table.capacity} pax</span>
                </div>
                {DINNER_SLOTS.map((slot) => {
                  const inCell = cellReservations(table.id, slot, dayReservations);
                  const hasConflict = inCell.some((r) => conflicts.has(r.id));
                  const isEmpty = inCell.length === 0;
                  const cellBg = hasConflict
                    ? dark
                      ? "bg-red-950/50 ring-1 ring-inset ring-red-500"
                      : "bg-red-50 ring-1 ring-inset ring-red-400"
                    : isEmpty
                      ? dark
                        ? "bg-gray-900/30"
                        : "bg-emerald-50/40"
                      : dark
                        ? "bg-gray-800"
                        : "bg-white";

                  return (
                    <div
                      key={slot}
                      className={`shrink-0 border-l p-1 ${cellBorder} ${cellBg} flex flex-col gap-0.5 justify-center`}
                      style={{ width: SLOT_W }}
                    >
                      {isEmpty ? (
                        <span className={`text-[10px] text-center font-medium ${dark ? "text-emerald-500/80" : "text-emerald-600"}`}>
                          Available
                        </span>
                      ) : (
                        inCell.map((r) => (
                          <div
                            key={r.id}
                            className={`rounded px-1 py-0.5 text-[10px] leading-tight ${
                              hasConflict
                                ? "bg-red-500 text-white"
                                : dark
                                  ? "bg-indigo-900/60 text-indigo-200"
                                  : "bg-[#FFF3E8] text-[#102A43]"
                            }`}
                          >
                            <div className="font-semibold truncate">{guestLabel(r)}</div>
                            <div className="opacity-90">{paxLabel(r)} pax</div>
                          </div>
                        ))
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className={`px-4 py-2 text-xs border-t ${cellBorder} ${subText}`}>
        Dinner service · {dayIso}
        {conflicts.size > 0 && (
          <span className="ml-2 text-red-500 font-medium">⚠ {conflicts.size} reservation(s) in a 2-hour overlap</span>
        )}
      </p>
    </div>
  );
}

export default function TableReservation() {
  const dark = useDarkMode();
  const { can, canAny, isAdmin } = usePermission();
  const canUpdateStatus = isAdmin || can("restaurant.tables.update") || can("restaurant.orders.update");
  const canWalkIn =
    isAdmin ||
    canAny("restaurant.reservations.manage", "restaurant.reservations.create", "restaurant.tables.create");
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [rows, setRows] = useState([]);
  const [reservationsRaw, setReservationsRaw] = useState([]);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState("list");
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [matrixDate, setMatrixDate] = useState(() => dayjs().startOf("day"));

  const load = useCallback(() => {
    setLoading(true);
    const dateParam = matrixDate ? matrixDate.format("YYYY-MM-DD") : "";
    const queryPath = dateParam
      ? `admin/table-reservations?date=${dateParam}`
      : "admin/table-reservations";

    Promise.all([
      request(withBranchScope(queryPath, selectedBranchId), "get"),
      request(withBranchScope("admin/restaurant-tables", selectedBranchId), "get"),
    ]).then(([resRes, tableRes]) => {
      if (!resRes?.errors) {
        const list = asList(resRes);
        setReservationsRaw(list);
        setRows(list.map(mapRow));
      } else {
        setReservationsRaw([]);
        setRows([]);
      }
      if (!tableRes?.errors) setTables(asList(tableRes));
      else setTables([]);
      setLoading(false);
    });
  }, [selectedBranchId, matrixDate]);

  useEffect(() => {
    load();
    const interval = setInterval(load, 30_000);
    return () => clearInterval(interval);
  }, [load]);

  useEffect(() => {
    if (viewMode === "matrix" && !matrixDate) {
      setMatrixDate(dayjs().startOf("day"));
    }
  }, [viewMode, matrixDate]);

  const updateStatus = async (row, status) => {
    const res = await request(`admin/table-reservations/${row.id}`, "put", { status });
    if (!res?.errors) {
      message.success("Reservation updated");
      load();
    } else {
      message.error("Failed to update reservation");
    }
  };

  const handleStatusChange = (row, value) => {
    if (!canUpdateStatus) return;
    if (value === "cancelled") {
      Modal.confirm({
        title: "Cancel reservation?",
        content: `Mark the table reservation for ${row.guest || "this guest"} as cancelled? This cannot be undone from the guest app without a new booking.`,
        okText: "Yes, cancel",
        cancelText: "Keep reservation",
        okType: "danger",
        centered: true,
        onOk: () => updateStatus(row.raw, value),
      });
      return;
    }
    updateStatus(row.raw, value);
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter((r) =>
      !q ||
      r.guest.toLowerCase().includes(q) ||
      r.table.toLowerCase().includes(q) ||
      r.branch.toLowerCase().includes(q) ||
      r.status.toLowerCase().includes(q) ||
      r.date.includes(q)
    );
  }, [rows, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const thead = dark ? "bg-gray-700/60" : "bg-[#F5F8FC]";
  const thText = dark ? "text-gray-400" : "text-[#829AB1]";
  const tbody = dark ? "bg-gray-800 divide-gray-700" : "bg-white divide-gray-100";
  const rowHover = dark ? "hover:bg-gray-700/50" : "hover:bg-[#F5F8FC]";
  const cellText = dark ? "text-gray-300" : "text-[#486581]";
  const cellMuted = dark ? "text-[#829AB1]" : "text-[#829AB1]";
  const divider = dark ? "divide-gray-700" : "divide-gray-200";
  const cellBorder = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const gridHead = dark ? "bg-gray-700/80" : "bg-[#F5F8FC]";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-5">
        <h2 className={`text-[26px] font-bold ${titleCls}`}>Table Reservation</h2>
        {canWalkIn && (
          <Button
            type="primary"
            icon={<MdAdd />}
            className="bg-[#FF6B00] hover:bg-[#e05e00] font-semibold"
            onClick={() => setWalkInOpen(true)}
          >
            Quick Walk-In / ចុះឈ្មោះភ្ញៀវផ្ទាល់
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 mb-6">
        {tables.slice(0, 12).map((t) => (
          <div key={t.id} className={`rounded-xl border p-3 text-center ${card}`}>
            <div className={`font-bold text-base ${titleCls}`}>{t.table_number}</div>
            <div className={`text-xs mb-1 ${subText}`}>{t.capacity} seats</div>
            <BadgeWithDot status={t.status === "available" ? "confirmed" : t.status} dark={dark} />
          </div>
        ))}
      </div>

      <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
        <div className={`px-6 py-4 border-b flex flex-col gap-3 ${cardHdr}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[18px] font-semibold ${titleCls}`}>Guest table bookings</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-[#FF6B00]/10 text-[#102A43] ring-[#FF6B00]/20"}`}>
                {filtered.length} records
              </span>
            </div>
            <div className="relative">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`} />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search guest, table…"
                className={searchCls}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Radio.Group
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value)}
              optionType="button"
              buttonStyle="solid"
              className="flex flex-wrap gap-0"
            >
              <Radio.Button value="list">📋 List View</Radio.Button>
              <Radio.Button value="matrix">🕒 Time-Slot Matrix</Radio.Button>
            </Radio.Group>
            <div className="flex items-center gap-2">
              <DatePicker
                value={matrixDate}
                onChange={(d) => setMatrixDate(d ? d.startOf("day") : null)}
                allowClear={viewMode === "list"}
                placeholder={viewMode === "list" ? "All Dates" : "Select Date"}
                className="w-36"
              />
              <Button size="middle" onClick={() => setMatrixDate(dayjs().startOf("day"))}>
                Today
              </Button>
            </div>
          </div>
        </div>

        {viewMode === "matrix" ? (
          <TimeSlotMatrix
            dark={dark}
            tables={tables}
            reservationsRaw={reservationsRaw}
            matrixDate={matrixDate ?? dayjs().startOf("day")}
            loading={loading}
            cellBorder={cellBorder}
            titleCls={titleCls}
            subText={subText}
            gridHead={gridHead}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className={`min-w-full divide-y ${divider}`}>
                <thead className={thead}>
                  <tr>
                    {["No.", "Guest", "Branch", "Table", "Date", "Time", "Guests", "Status", "Update"].map((h) => (
                      <th key={h} className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText} ${h === "No." ? "w-12 px-4" : ""}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className={`${tbody} divide-y`}>
                  {loading ? (
                    <tr><td colSpan={9} className={`py-16 text-center text-sm ${subText}`}>Loading…</td></tr>
                  ) : pageItems.length === 0 ? (
                    <tr><td colSpan={9} className={`py-16 text-center text-sm ${subText}`}>No reservations found</td></tr>
                  ) : pageItems.map((r, idx) => (
                    <tr key={r.id} className={`transition-colors ${rowHover}`}>
                      <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>{(page - 1) * PAGE_SIZE + idx + 1}</td>
                      <td className={`px-6 py-4 text-sm font-medium ${titleCls}`}>{r.guest}</td>
                      <td className={`px-6 py-4 text-sm ${cellText}`}>{r.branch}</td>
                      <td className={`px-6 py-4 text-sm ${cellText}`}>{r.table}</td>
                      <td className={`px-6 py-4 text-sm ${cellText}`}>{r.date}</td>
                      <td className={`px-6 py-4 text-sm ${cellText}`}>{r.time}</td>
                      <td className={`px-6 py-4 text-sm ${cellText}`}>{r.guests}</td>
                      <td className="px-6 py-4 whitespace-nowrap"><BadgeWithDot status={r.status} dark={dark} /></td>
                      <td className="px-6 py-4">
                        {canUpdateStatus ? (
                          <Select
                            size="small"
                            value={r.status}
                            onChange={(value) => handleStatusChange(r, value)}
                            className="min-w-[8rem]"
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <Option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</Option>
                            ))}
                          </Select>
                        ) : (
                          <Tag color={STATUS_TAG_COLOR[r.status] ?? "default"} className="m-0">
                            {String(r.status).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                          </Tag>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`px-6 py-3 border-t flex items-center justify-between text-sm ${cardHdr} ${subText}`}>
              <span>Page {page} of {totalPages} · {filtered.length} records</span>
              <div className="flex items-center gap-1">
                <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className={pageBtn}>Previous</Button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <Button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${page === p ? "bg-[#FF6B00] text-white" : dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#486581]"}`}
                  >
                    {p}
                  </Button>
                ))}
                <Button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={pageBtn}>Next</Button>
              </div>
            </div>
          </>
        )}
      </div>

      <QuickWalkInModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        onSaved={load}
        tables={tables}
        reservations={reservationsRaw}
        selectedBranchId={selectedBranchId}
        dark={dark}
      />
    </div>
  );
}