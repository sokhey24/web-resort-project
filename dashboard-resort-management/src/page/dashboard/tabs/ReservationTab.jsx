import { useCallback, useEffect, useState } from "react";
import { Spin, Modal, Form, Select, message, Button } from "antd";
import { FaCalendarAlt, FaCheckCircle, FaClock, FaTimesCircle } from "react-icons/fa";
import { MdEdit, MdDelete, MdSearch } from "react-icons/md";
import { request } from "../../../util/request";
import { buildQS, DateFilter } from "../../FilterData/Filter_data";
import { fmtDateTime } from "../../../util/fmtDateTime";
import { useBookingStore } from "../../../store/BookingStore";
import { useBranchStore } from "../../../store/useBranchStore";
import DashboardStatCard from "../../../components/dashboard/DashboardStatCard";
import { StatusBadge } from "../components/DashboardShared";
import { asList, paginationFrom } from "../../Room/roomHelpers";

const { Option } = Select;
const BOOKING_STATUSES = ["all", "pending", "confirmed", "checked_in", "checked_out", "cancelled", "completed"];
const RES_PAGE_SIZE = 8;

export default function ReservationTab({ dark, onOpenDetail, dateFilter, sharedDateFilter }) {
  const [stats, setStats] = useState({ total: 0, confirmed: 0, pending: 0, cancelled: 0 });
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [localFilter, setLocalFilter] = useState({ date: null, month: null, year: null });
  const filter = sharedDateFilter ? (dateFilter ?? localFilter) : localFilter;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [form] = Form.useForm();

  const globalBookings = useBookingStore((s) => s.bookings);
  const { updateBooking } = useBookingStore();

  useEffect(() => {
    if (!globalBookings.length) return;
    setBookings((prev) =>
      prev.map((b) => {
        const g = globalBookings.find((x) => x.id === b.id);
        return g ? { ...b, ...g } : b;
      }),
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalBookings]);

  const loadKpiStats = async (f = filter) => {
    const qs = buildQS({ ...f, branchId: selectedBranchId });
    const dash = await request(`admin/dashboard${qs}`, "get");
    const payload = dash?.data ?? dash;
    if (!payload || dash?.errors) return;

    const byStatus = Object.fromEntries(
      (payload.booking_statistics ?? []).map((row) => [row.status, Number(row.count ?? 0)]),
    );

    setStats({
      total: Number(payload.statistics?.total_bookings ?? 0),
      confirmed: byStatus.confirmed ?? 0,
      pending: byStatus.pending ?? 0,
      cancelled: byStatus.cancelled ?? 0,
    });
  };

  const loadBookings = async (f = filter, pageNum = page) => {
    setLoading(true);
    const qs = buildQS({ ...f, branchId: selectedBranchId });
    const params = {
      page: pageNum,
      per_page: RES_PAGE_SIZE,
    };
    if (statusFilter !== "all") params.status = statusFilter;
    if (search.trim()) params.search = search.trim();

    const res = await request(`admin/bookings${qs}`, "get", params);
    if (!res?.errors) {
      const rows = asList(res);
      setBookings(rows);
      const meta = paginationFrom(res);
      const total = Number(meta.total ?? res?.total ?? rows.length);
      setListTotal(total);
      setTotalPages(Math.max(1, meta.last || Math.ceil(total / RES_PAGE_SIZE)));
    }
    setLoading(false);
  };

  const load = async (f = filter, pageNum = page) => {
    await Promise.all([loadKpiStats(f), loadBookings(f, pageNum)]);
  };

  useEffect(() => {
    load(filter, page);
  }, [selectedBranchId, filter, page, statusFilter, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFilter = (f) => {
    if (sharedDateFilter) return;
    setLocalFilter(f);
    setPage(1);
  };

  const openEdit = (r) => {
    setEditing(r);
    form.setFieldsValue({ status: r.status });
    setModal(true);
  };

  const handleDelete = (id) => {
    Modal.confirm({
      title: "Delete Booking",
      content: "Are you sure you want to delete this booking? This action cannot be undone.",
      okText: "Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        const res = await request(`admin/bookings/${id}`, "delete");
        if (!res?.errors) {
          message.success("Booking deleted successfully");
          load();
        } else message.error("Failed to delete booking");
      },
    });
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    setSaving(true);
    const res = await request(`admin/bookings/${editing.id}`, "put", values);
    setSaving(false);
    if (!res?.errors) {
      if (res?.data) updateBooking(res.data);
      message.success("Updated");
      setModal(false);
      load();
    } else message.error("Failed to update");
  };

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#486581]";
  const thead = dark ? "bg-gray-700/60" : "bg-[#F5F8FC]";
  const thText = dark ? "text-gray-400" : "text-[#486581]";
  const tbody = dark ? "bg-gray-800 divide-gray-700" : "bg-white divide-[#D9E2EC]";
  const rowHover = dark ? "hover:bg-gray-700/50" : "hover:bg-[#F5F8FC]";
  const cellText = dark ? "text-gray-300" : "text-[#486581]";
  const cellMuted = dark ? "text-[#829AB1]" : "text-[#829AB1]";
  const divider = dark ? "divide-gray-700" : "divide-[#D9E2EC]";
  const filterBg = dark ? "bg-gray-700" : "bg-[#F5F8FC]";
  const filterBtn = dark ? "text-gray-400 hover:text-gray-200" : "text-[#486581] hover:text-[#102A43]";
  const filterAct = dark ? "bg-gray-600 text-gray-100 shadow" : "bg-white text-[#102A43] shadow";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48 placeholder:text-[#829AB1]";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold text-[#486581] hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  const openDetail = useCallback(
    (key) => onOpenDetail?.(key, { filter }),
    [onOpenDetail, filter],
  );

  return (
    <Spin spinning={loading}>
      {!sharedDateFilter ? (
        <DateFilter filter={filter} onChange={handleFilter} dark={dark} />
      ) : null}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <DashboardStatCard title="Total Reservations" value={stats.total} icon={<FaCalendarAlt />} color="#1677ff" dark={dark} detailKey="total_bookings" onClick={openDetail} />
        <DashboardStatCard title="Confirmed" value={stats.confirmed} icon={<FaCheckCircle />} color="#52c41a" dark={dark} detailKey="bookings_confirmed" onClick={openDetail} />
        <DashboardStatCard title="Pending" value={stats.pending} icon={<FaClock />} color="#faad14" dark={dark} detailKey="bookings_pending" onClick={openDetail} />
        <DashboardStatCard title="Cancelled" value={stats.cancelled} icon={<FaTimesCircle />} color="#ff4d4f" dark={dark} detailKey="bookings_cancelled" onClick={openDetail} />
      </div>

      <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
        <div className={`px-6 py-4 border-b flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${cardHdr}`}>
          <div className="flex items-center gap-2">
            <span className={`text-[18px] font-semibold ${titleCls}`}>Recent Reservations</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${
                dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-[#FF6B00]/10 text-[#102A43] ring-[#FF6B00]/20"
              }`}
            >
              {listTotal} bookings
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className={`flex gap-1 rounded-lg p-1 overflow-x-auto ${filterBg}`}>
              {BOOKING_STATUSES.map((s) => (
                <Button
                  key={s}
                  onClick={() => {
                    setStatusFilter(s);
                    setPage(1);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === s ? filterAct : filterBtn
                  }`}
                >
                  {s === "all" ? "All" : s.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </Button>
              ))}
            </div>
            <div className="relative">
              <MdSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-lg text-gray-400" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search…"
                className={searchCls}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={`min-w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider w-12 ${thText}`}>No.</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Guest</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Room</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Check-in</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Check-out</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Status</th>
                <th className={`px-4 py-3 text-center text-xs font-medium uppercase tracking-wider ${thText}`}>Action</th>
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {loading ? (
                <tr>
                  <td colSpan={8} className={`py-16 text-center text-sm ${subText}`}>
                    Loading…
                  </td>
                </tr>
              ) : bookings.length === 0 ? (
                <tr>
                  <td colSpan={8} className={`py-16 text-center text-sm ${subText}`}>
                    No reservations found
                  </td>
                </tr>
              ) : (
                bookings.map((b, idx) => (
                  <tr key={b.id} className={`transition-colors ${rowHover}`}>
                    <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>
                      {((page - 1) * RES_PAGE_SIZE) + idx + 1}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-semibold text-xs shrink-0 ${
                            dark ? "bg-[#1a3a5c]" : "bg-[#FF6B00]"
                          }`}
                        >
                          {b.user?.name?.charAt(0).toUpperCase() ?? "?"}
                        </div>
                        <div className="min-w-0">
                          <p className={`text-sm font-medium truncate ${titleCls}`}>{b.user?.name ?? "—"}</p>
                          <p className={`text-xs truncate ${subText}`}>{b.user?.email ?? ""}</p>
                        </div>
                      </div>
                    </td>
                    <td className={`px-6 py-4 whitespace-nowrap text-sm ${cellText}`}>{b.rooms?.[0]?.room_number ?? "—"}</td>
                    <td className={`px-6 py-4 whitespace-nowrap text-sm ${cellText}`}>{fmtDateTime(b.check_in)}</td>
                    <td className={`px-6 py-4 whitespace-nowrap text-sm ${cellText}`}>{fmtDateTime(b.check_out)}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <StatusBadge value={b.status} dark={dark} />
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <Button
                          onClick={() => openEdit(b)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                            dark ? "bg-blue-900/40 text-blue-400 hover:bg-blue-900/70" : "bg-[#FFF3E8] text-[#FF6B00] hover:bg-orange-100"
                          }`}
                        >
                          <MdEdit size={14} /> Edit
                        </Button>
                        <Button
                          onClick={() => handleDelete(b.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                            dark ? "bg-red-900/40 text-red-400 hover:bg-red-900/70" : "bg-red-50 text-red-600 hover:bg-red-100"
                          }`}
                        >
                          <MdDelete size={14} /> Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className={`px-6 py-3 border-t flex items-center justify-between text-sm ${cardHdr} ${subText}`}>
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className={pageBtn}>
              Previous
            </Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <Button
                key={p}
                onClick={() => setPage(p)}
                className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                  page === p ? "bg-[#FF6B00] text-white" : dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#486581]"
                }`}
              >
                {p}
              </Button>
            ))}
            <Button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={pageBtn}>
              Next
            </Button>
          </div>
        </div>
      </div>

      <Modal title="Edit Booking" open={modal} onOk={handleSave} onCancel={() => setModal(false)} confirmLoading={saving} okText="Save">
        <Form form={form} layout="vertical">
          <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select>
              <Option value="pending">Pending</Option>
              <Option value="confirmed">Confirmed</Option>
              <Option value="checked_in">Checked In</Option>
              <Option value="checked_out">Checked Out</Option>
              <Option value="cancelled">Cancelled</Option>
              <Option value="completed">Completed</Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </Spin>
  );
}
