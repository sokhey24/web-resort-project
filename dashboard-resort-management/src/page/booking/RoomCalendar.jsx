import { useState, useEffect, useCallback, useMemo } from "react";
import {
  App,
  Button,
  Select,
  Space,
  DatePicker,
  Spin,
  Tooltip,
  Badge,
} from "antd";
import {
  LeftOutlined,
  RightOutlined,
  CalendarOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import isBetween from "dayjs/plugin/isBetween";
import { isRequestAborted, request } from "../../util/request";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import useCatalogData from "../../hooks/useCatalogData";
import usePermission from "../../util/usePermission";
import { asList } from "../Room/roomHelpers";
import BookingFormModal from "./BookingFormModal";

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isBetween);

const RESORT_TZ = "Asia/Phnom_Penh";
const ALL_ROOM_TYPES = "";
const ALL_BRANCHES = "";
const ROOMS_PER_PAGE = 50;

const STATUS_COLORS = {
  confirmed: "bg-blue-500 text-white border-blue-600",
  checked_in: "bg-emerald-600 text-white border-emerald-700",
  checked_out: "bg-amber-500 text-white border-amber-600",
  completed: "bg-gray-500 text-white border-gray-600",
  pending: "bg-purple-500 text-white border-purple-600",
};

async function fetchAllRooms(selectedBranchId, signal) {
  let allRooms = [];
  let currentPage = 1;
  let lastPage = 1;

  do {
    // Use per_page=50 to strictly satisfy backend validation (max: 50)
    const url = withBranchScope(
      `admin/rooms?per_page=${ROOMS_PER_PAGE}&page=${currentPage}`,
      selectedBranchId,
    );
    const res = await request(url, "get", {}, { signal });
    if (res?.errors) {
      return { rooms: [], error: res };
    }
    allRooms = [...allRooms, ...asList(res)];
    lastPage = res?.meta?.last_page ?? res?.last_page ?? 1;
    currentPage += 1;
  } while (currentPage <= lastPage && currentPage <= 40);

  return { rooms: allRooms, error: null };
}

function RoomCalendarView() {
  const { message } = App.useApp();
  const selectedBranchId = useBranchStore((state) => state.selectedBranchId);
  const setSelectedBranchId = useBranchStore((state) => state.setSelectedBranchId);
  const { resorts, branches } = useCatalogData({ autoFetch: true });
  const { canAny, isAdmin } = usePermission();
  const canCreate = isAdmin || canAny("bookings.create", "resort.bookings.create", "admin.resorts.create");

  const [loading, setLoading] = useState(false);
  const [rooms, setRooms] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [roomTypes, setRoomTypes] = useState([]);
  const [users, setUsers] = useState([]);

  const [currentMonth, setCurrentMonth] = useState(() => dayjs().tz(RESORT_TZ).startOf("month"));
  const [selectedRoomType, setSelectedRoomType] = useState(ALL_ROOM_TYPES);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formInitialValues, setFormInitialValues] = useState(null);

  const daysInMonth = useMemo(() => {
    const totalDays = currentMonth.daysInMonth();
    const days = [];
    for (let d = 1; d <= totalDays; d += 1) {
      days.push(currentMonth.date(d));
    }
    return days;
  }, [currentMonth]);

  const branchOptions = useMemo(
    () =>
      branches
        .filter((b) => b?.id != null)
        .map((b) => ({ value: b.id, label: b.name ?? `Branch ${b.id}` })),
    [branches],
  );

  const loadCalendarData = useCallback(async (signal) => {
    setLoading(true);
    try {
      const stayFrom = currentMonth.startOf("month").format("YYYY-MM-DD");
      const stayTo = currentMonth.endOf("month").format("YYYY-MM-DD");

      const bookingsQs = new URLSearchParams({
        stay_from: stayFrom,
        stay_to: stayTo,
        per_page: "200",
      });
      const bookingsUrl = withBranchScope(`admin/bookings?${bookingsQs.toString()}`, selectedBranchId);
      const typesUrl = withBranchScope("admin/room-types?per_page=50", selectedBranchId);

      const [roomsResult, bookingsRes, typesRes] = await Promise.all([
        fetchAllRooms(selectedBranchId, signal),
        request(bookingsUrl, "get", {}, { signal }),
        request(typesUrl, "get", {}, { signal }),
      ]);

      if (isRequestAborted(bookingsRes) || isRequestAborted(typesRes)) return;

      if (roomsResult.error || bookingsRes?.errors) {
        message.error("Failed to load room allocation calendar.");
        setRooms([]);
        setBookings([]);
        return;
      }

      setRooms(roomsResult.rooms);
      setBookings(asList(bookingsRes).filter((b) => b.status !== "cancelled"));
      setRoomTypes(typesRes?.errors ? [] : asList(typesRes));
    } catch {
      message.error("Failed to load room allocation calendar.");
    } finally {
      setLoading(false);
    }
  }, [currentMonth, message, selectedBranchId]);

  useEffect(() => {
    const controller = new AbortController();
    loadCalendarData(controller.signal);
    return () => controller.abort();
  }, [loadCalendarData]);

  useEffect(() => {
    if (!isModalOpen) return;
    request("admin/guests", "get").then((res) => {
      if (res?.data) setUsers(Array.isArray(res.data) ? res.data : []);
      else request("admin/users", "get").then((u) => {
        if (u?.data) setUsers(Array.isArray(u.data) ? u.data : []);
      });
    });
  }, [isModalOpen]);

  const filteredRooms = useMemo(() => {
    if (!selectedRoomType) return rooms;
    return rooms.filter((r) => {
      const typeId = r.room_type_id ?? r.room_type?.id ?? r.roomType?.id;
      return String(typeId) === String(selectedRoomType);
    });
  }, [rooms, selectedRoomType]);

  const handlePrevMonth = () => setCurrentMonth((prev) => prev.subtract(1, "month"));
  const handleNextMonth = () => setCurrentMonth((prev) => prev.add(1, "month"));
  const handleToday = () => setCurrentMonth(dayjs().tz(RESORT_TZ).startOf("month"));

  const getBookingForSlot = (roomId, dayDate) => {
    const dayStr = dayDate.format("YYYY-MM-DD");
    return bookings.find((b) => {
      const hasRoom = (b.rooms || []).some((rm) => Number(rm.id) === Number(roomId));
      if (!hasRoom) return false;
      const start = dayjs(b.check_in).tz(RESORT_TZ).format("YYYY-MM-DD");
      const end = dayjs(b.check_out).tz(RESORT_TZ).format("YYYY-MM-DD");
      return dayStr >= start && dayStr < end;
    });
  };

  const handleCellClick = (room, day) => {
    if (!canCreate) return;
    const existing = getBookingForSlot(room.id, day);
    if (existing) return;
    setFormInitialValues({
      room_ids: [room.id],
      check_in: day.format("YYYY-MM-DD"),
      check_out: day.add(1, "day").format("YYYY-MM-DD"),
      ...(room.resort_id != null ? { resort_id: room.resort_id } : {}),
      ...(room.branch_id != null ? { branch_id: room.branch_id } : {}),
      ...(selectedBranchId && room.branch_id == null ? { branch_id: selectedBranchId } : {}),
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setFormInitialValues(null);
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-slate-800 p-4 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <CalendarOutlined className="text-blue-600" />
            Room Allocation Calendar
          </h1>
          <p className="text-xs text-gray-500">
            {currentMonth.format("MMMM YYYY")} · {filteredRooms.length} rooms
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            placeholder="Branch"
            className="min-w-[160px]"
            size="small"
            value={selectedBranchId == null ? ALL_BRANCHES : selectedBranchId}
            options={[{ value: ALL_BRANCHES, label: "All branches" }, ...branchOptions]}
            onChange={(v) => setSelectedBranchId(v === ALL_BRANCHES || v == null ? null : Number(v))}
          />

          <Select
            size="small"
            value={selectedRoomType || ALL_ROOM_TYPES}
            onChange={(val) => setSelectedRoomType(val)}
            className="w-44"
            placeholder="All Room Types"
          >
            <Select.Option value={ALL_ROOM_TYPES}>All Room Types</Select.Option>
            {roomTypes
              .filter((t) => t?.id != null)
              .map((t) => (
                <Select.Option key={t.id} value={String(t.id)}>
                  {t.name ?? `Type ${t.id}`}
                </Select.Option>
              ))}
          </Select>

          <Space orientation="horizontal" size="small">
            <Button size="small" icon={<LeftOutlined />} onClick={handlePrevMonth} />
            <DatePicker
              picker="month"
              size="small"
              allowClear={false}
              value={currentMonth}
              format="MMM YYYY"
              onChange={(d) => d && setCurrentMonth(d.tz(RESORT_TZ).startOf("month"))}
              className="w-28"
            />
            <Button size="small" icon={<RightOutlined />} onClick={handleNextMonth} />
            <Button size="small" onClick={handleToday}>
              Today
            </Button>
            <Button size="small" icon={<ReloadOutlined />} onClick={() => loadCalendarData()} />
          </Space>

          {canCreate && (
            <Button
              type="primary"
              size="small"
              icon={<PlusOutlined />}
              onClick={() => {
                setFormInitialValues(null);
                setIsModalOpen(true);
              }}
              className="bg-[#FF6B00] hover:!bg-[#e05e00] border-none"
            >
              New booking
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-400 px-2">
        <span className="font-semibold text-gray-700 dark:text-gray-300">Legend:</span>
        <span className="flex items-center gap-1"><Badge color="purple" text="Pending" /></span>
        <span className="flex items-center gap-1"><Badge color="blue" text="Confirmed" /></span>
        <span className="flex items-center gap-1"><Badge color="green" text="In-house" /></span>
        <span className="flex items-center gap-1"><Badge color="orange" text="Checked out" /></span>
      </div>

      <Spin spinning={loading} description="Loading calendar allocation...">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-gray-50 dark:bg-slate-900 border-b border-gray-200 dark:border-slate-700">
                <th className="sticky left-0 z-20 bg-gray-50 dark:bg-slate-900 px-4 py-3 font-semibold text-gray-700 dark:text-gray-300 min-w-[140px] border-r border-gray-200 dark:border-slate-700">
                  Room
                </th>
                {daysInMonth.map((day) => {
                  const isToday = day.isSame(dayjs().tz(RESORT_TZ), "day");
                  return (
                    <th
                      key={day.format("YYYY-MM-DD")}
                      className={`px-2 py-2 text-center min-w-[36px] font-medium border-r border-gray-100 dark:border-slate-800 ${
                        isToday ? "bg-blue-50 dark:bg-blue-950/40 text-blue-600 font-bold" : "text-gray-600 dark:text-gray-400"
                      }`}
                    >
                      <div className="text-[10px] uppercase">{day.format("ddd")}</div>
                      <div className="text-xs">{day.format("D")}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filteredRooms.length === 0 && !loading ? (
                <tr>
                  <td colSpan={daysInMonth.length + 1} className="py-12 text-center text-gray-500">
                    No rooms for this branch or filter.
                  </td>
                </tr>
              ) : (
                filteredRooms.map((room) => (
                  <tr
                    key={room.id}
                    className="border-b border-gray-100 dark:border-slate-800 hover:bg-gray-50/50 dark:hover:bg-slate-750 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-800 px-4 py-2.5 font-medium text-gray-800 dark:text-gray-200 border-r border-gray-200 dark:border-slate-700 whitespace-nowrap shadow-[2px_0_4px_rgba(0,0,0,0.02)]">
                      <div className="font-semibold text-sm">Room {room.room_number}</div>
                      <div className="text-[10px] text-gray-400 truncate max-w-[120px]">
                        {room.room_type?.name ?? room.roomType?.name ?? "Standard"}
                      </div>
                    </td>

                    {daysInMonth.map((day) => {
                      const booking = getBookingForSlot(room.id, day);
                      const isToday = day.isSame(dayjs().tz(RESORT_TZ), "day");

                      if (booking) {
                        const colorClass = STATUS_COLORS[booking.status] || "bg-gray-600 text-white";
                        return (
                          <td
                            key={day.format("YYYY-MM-DD")}
                            className={`p-0.5 border-r border-gray-100 dark:border-slate-800 text-center ${
                              isToday ? "bg-blue-50/30 dark:bg-blue-950/20" : ""
                            }`}
                          >
                            <Tooltip
                              title={(
                                <div>
                                  <div className="font-bold">{booking.booking_code}</div>
                                  <div>Guest: {booking.user?.name || "Guest"}</div>
                                  <div>Status: {booking.status}</div>
                                  <div>
                                    Stay: {dayjs(booking.check_in).format("DD MMM")} – {dayjs(booking.check_out).format("DD MMM")}
                                  </div>
                                </div>
                              )}
                            >
                              <div className={`w-full h-8 rounded text-[10px] flex items-center justify-center font-medium shadow-xs truncate px-1 ${colorClass}`}>
                                {booking.booking_code ?? `BK-${booking.id}`}
                              </div>
                            </Tooltip>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={day.format("YYYY-MM-DD")}
                          onClick={() => handleCellClick(room, day)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") handleCellClick(room, day);
                          }}
                          role={canCreate ? "button" : undefined}
                          tabIndex={canCreate ? 0 : undefined}
                          className={`h-8 border-r border-gray-100 dark:border-slate-800 transition-colors ${
                            canCreate ? "hover:bg-blue-50/60 dark:hover:bg-blue-900/30 cursor-pointer" : ""
                          } ${isToday ? "bg-blue-50/30 dark:bg-blue-950/20" : ""}`}
                        />
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Spin>

      {isModalOpen && (
        <BookingFormModal
          initialValues={formInitialValues}
          resorts={resorts}
          branches={branches}
          users={users}
          scopedBranchId={selectedBranchId}
          branchScopeLocked={Boolean(selectedBranchId)}
          onClose={closeModal}
          onSaved={() => {
            closeModal();
            loadCalendarData();
          }}
        />
      )}
    </div>
  );
}

export default function RoomCalendar() {
  return (
    <App>
      <RoomCalendarView />
    </App>
  );
}