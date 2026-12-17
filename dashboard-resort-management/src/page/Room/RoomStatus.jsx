import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Form, Input, Select, message, Button, InputNumber, Table } from "antd";
import { MdSearch, MdEdit, MdDelete } from "react-icons/md";
import { request } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import usePermission from "../../util/usePermission";
import useRole from "../../util/useRole";
import { PriceWithDiscount } from "./RoomPrice.jsx";
import {
  MAX_DISCOUNT_PERCENT,
  ROOM_STATUSES,
  STATUS_STYLE,
  STATUS_COLORS,
  applyFormErrors,
  effectiveDiscountPercent,
  roomActionClass,
  roomModalOkClass,
  roomModalCancelClass,
  roomPageTitleClass,
  roomPageSubTextClass,
  roomCardClass,
  roomCardHeaderBorderClass,
  roomTableHeaderTextClass,
  roomCountBadgeClass,
  roomStatusSearchClass,
} from "./roomHelpers";
import ConfirmDialog from "../../components/ConfirmDialog";
import { withBranchScope } from "../../util/withBranchScope";
import { useBranchStore } from "../../store/useBranchStore";

export function RoomStatusBadge({ status, dark }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.maintenance;
  const label = status ? status.replace(/_/g, " ") : "Unknown";
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 capitalize ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {label}
    </span>
  );
}

const PER_PAGE = 50;
const BULK_STATUSES = ["available", "maintenance", "reserved", "occupied"];

function BadgeWithDot({ status, dark }) {
  return <RoomStatusBadge status={status} dark={dark} />;
}

export default function RoomStatus() {
  const dark = useDarkMode();
  const { canAny } = usePermission();
  const { isAdmin } = useRole();
  const canEdit = isAdmin || canAny("admin.resorts.update", "resort.rooms.update");
  const canDelete = isAdmin || canAny("admin.resorts.delete", "resort.rooms.delete");
  const [rooms, setRooms] = useState([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [statusStats, setStatusStats] = useState({
    available: 0,
    occupied: 0,
    maintenance: 0,
    reserved: 0,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterFloor, setFilterFloor] = useState("all");
  const [filterRoomType, setFilterRoomType] = useState("all");
  const [floorOptions, setFloorOptions] = useState([]);
  const [roomTypeOptions, setRoomTypeOptions] = useState([]);
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [bulkStatus, setBulkStatus] = useState("available");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [form] = Form.useForm();
  const globalBranchId = useBranchStore((s) => s.selectedBranchId);

  useEffect(() => {
    request(withBranchScope("admin/room-types?per_page=100", globalBranchId), "get").then((res) => {
      const list = Array.isArray(res?.data) ? res.data : [];
      setRoomTypeOptions(
        list.map((t) => ({ value: t.id, label: t.name || `Type #${t.id}` }))
      );
    });
  }, [globalBranchId]);

  const fetchRooms = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({
      per_page: String(PER_PAGE),
      page: String(page),
    });
    if (filterStatus && filterStatus !== "all") params.set("status", filterStatus);
    if (filterFloor && filterFloor !== "all") params.set("floor", filterFloor);
    if (filterRoomType && filterRoomType !== "all") params.set("room_type_id", String(filterRoomType));
    if (search.trim()) params.set("search", search.trim());

    request(withBranchScope(`admin/rooms?${params.toString()}`, globalBranchId), "get")
      .then((res) => {
        if (res?.errors) {
          message.error(res.errors.message ?? "Unable to load rooms.");
          setRooms([]);
          setTotal(0);
          return;
        }
        const rows = Array.isArray(res?.data) ? res.data : [];
        setRooms(rows);
        setTotal(Number(res?.total ?? rows.length));
        setLastPage(Math.max(1, Number(res?.last_page) || 1));
        if (res?.stats) {
          setStatusStats({
            available: Number(res.stats.available) || 0,
            occupied: Number(res.stats.occupied) || 0,
            maintenance: Number(res.stats.maintenance) || 0,
            reserved: Number(res.stats.reserved) || 0,
            total: Number(res.stats.total) || Number(res?.total) || rows.length,
          });
        }
        const floors = [...new Set(rows.map((r) => r.floor).filter(Boolean))].sort();
        setFloorOptions((prev) => {
          const merged = new Set([...prev, ...floors]);
          return [...merged].sort();
        });
      })
      .catch(() => {
        setRooms([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [page, filterStatus, filterFloor, filterRoomType, search, globalBranchId]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  useEffect(() => {
    if (page > lastPage) setPage(lastPage);
  }, [page, lastPage]);

  const openEdit = (r) => {
    setEditing(r);
    form.setFieldsValue({
      room_number: r.room_number,
      floor: r.floor,
      price_per_night: r.price_per_night != null ? Number(r.price_per_night) : undefined,
      discount_percent: r.discount_percent != null ? Number(r.discount_percent) : undefined,
      status: r.status,
      notes: r.notes,
    });
    setModal(true);
  };

  const handleDelete = async () => {
    if (!confirm) return;
    const id = confirm.room.id;
    setConfirm((c) => ({ ...c, loading: true }));
    const res = await request(`admin/rooms/${id}`, "delete");
    setConfirm(null);
    if (res?.errors) {
      message.error(res.errors.message ?? "Failed to delete");
      return;
    }
    message.success("Room deleted");
    fetchRooms();
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    setSaving(true);
    const res = await request(`admin/rooms/${editing.id}`, "put", {
      room_number: values.room_number,
      floor: values.floor != null ? String(values.floor) : null,
      price_per_night: values.price_per_night,
      discount_percent: values.discount_percent ?? null,
      status: values.status,
      notes: values.notes,
    });
    setSaving(false);
    if (res?.errors) {
      applyFormErrors(form, res.errors);
      message.error(res.errors.message ?? "Unable to update room.");
      return;
    }
    message.success("Room updated");
    setModal(false);
    fetchRooms();
  };

  const applyBulkStatus = async () => {
    if (!selectedRowKeys.length || !canEdit) return;
    setBulkBusy(true);
    const res = await request("admin/rooms/bulk-status", "put", {
      ids: selectedRowKeys,
      status: bulkStatus,
    });
    setBulkBusy(false);
    if (res?.errors) {
      message.error(res.errors.message ?? "Bulk update failed.");
      return;
    }
    message.success(`Updated ${selectedRowKeys.length} room(s) to ${bulkStatus.replace(/_/g, " ")}`);
    setSelectedRowKeys([]);
    fetchRooms();
  };

  const rowSelection = canEdit
    ? {
        selectedRowKeys,
        onChange: (keys) => setSelectedRowKeys(keys),
      }
    : undefined;

  const { available, occupied, maintenance, reserved } = statusStats;

  const card = roomCardClass(dark);
  const cardHdr = roomCardHeaderBorderClass(dark);
  const titleCls = roomPageTitleClass(dark);
  const subText = roomPageSubTextClass(dark);
  const cellText = dark ? "text-gray-300" : "text-slate-600";
  const searchCls = roomStatusSearchClass(dark);

  const columns = useMemo(
    () => [
      {
        title: "No.",
        key: "no",
        width: 64,
        render: (_, __, idx) => (page - 1) * PER_PAGE + idx + 1,
      },
      {
        title: "Room",
        dataIndex: "room_number",
        key: "room_number",
        width: 120,
        ellipsis: true,
        render: (v) => <span className={`font-medium ${titleCls}`}>{v}</span>,
      },
      {
        title: "Type",
        key: "type",
        width: 160,
        ellipsis: true,
        render: (_, r) => <span className={cellText}>{r.room_type?.name ?? "—"}</span>,
      },
      {
        title: "Floor",
        dataIndex: "floor",
        key: "floor",
        width: 88,
        render: (v) => <span className={cellText}>{v ?? "—"}</span>,
      },
      {
        title: "Price/Night",
        key: "price",
        width: 150,
        render: (_, r) => (
          <PriceWithDiscount
            room={r}
            percent={r.effective_discount_percent ?? effectiveDiscountPercent(r)}
            dark={dark}
          />
        ),
      },
      {
        title: "Status",
        dataIndex: "status",
        key: "status",
        width: 140,
        render: (v) => <BadgeWithDot status={v} dark={dark} />,
      },
      {
        title: "Action",
        key: "action",
        width: 188,
        align: "center",
        render: (_, r) => (
          <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
            {canEdit && (
              <Button className={roomActionClass(dark)} onClick={() => openEdit(r)}>
                <MdEdit size={14} /> Edit
              </Button>
            )}
            {canDelete && (
              <Button className={roomActionClass(dark)} onClick={() => setConfirm({ room: r, loading: false })}>
                <MdDelete size={14} /> Delete
              </Button>
            )}
          </div>
        ),
      },
    ],
    [page, dark, titleCls, cellText, canEdit, canDelete]
  );

  return (
    <div className={`w-full min-w-0 max-w-full min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-brand-surface-dark" : "bg-brand-surface-light"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <h2 className={`text-2xl sm:text-[26px] font-bold mb-5 ${titleCls}`}>Room Status</h2>

      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {[
          { label: "Available", value: available, color: STATUS_COLORS.available },
          { label: "Occupied", value: occupied, color: STATUS_COLORS.occupied },
          { label: "Reserved", value: reserved, color: STATUS_COLORS.reserved },
          { label: "Maintenance", value: maintenance, color: STATUS_COLORS.maintenance },
        ].map((s) => (
          <div key={s.label} className={`min-w-0 rounded-xl border p-4 ${card}`}>
            <p className={`text-[13px] font-semibold uppercase tracking-wide mb-1 break-words ${subText}`}>{s.label}</p>
            <p className="text-2xl sm:text-[28px] font-bold tabular-nums" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
      </div>

      {selectedRowKeys.length > 0 && canEdit && (
        <div className={`rounded-xl border px-4 py-3 mb-4 flex flex-wrap items-center gap-3 ${card}`}>
          <span className={`text-sm font-semibold ${titleCls}`}>{selectedRowKeys.length} selected</span>
          <Select
            size="small"
            value={bulkStatus}
            onChange={setBulkStatus}
            style={{ minWidth: 160 }}
            options={BULK_STATUSES.map((s) => ({
              value: s,
              label: s.replace(/_/g, " "),
            }))}
          />
          <Button type="primary" loading={bulkBusy} onClick={applyBulkStatus} className="!bg-[#FF6B00] hover:!bg-[#e05e00]">
            Bulk change status
          </Button>
          <Button type="text" onClick={() => setSelectedRowKeys([])}>Clear selection</Button>
        </div>
      )}

      <div className={`min-w-0 rounded-xl shadow-sm border ${card}`}>
        <div className={`px-4 sm:px-6 py-4 border-b flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between ${cardHdr}`}>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[18px] font-semibold ${titleCls}`}>All Rooms</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${roomCountBadgeClass(dark)}`}>
              {total} rooms
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full xl:w-auto">
            <div className="w-full sm:w-[140px]">
              <Select
                allowClear
                placeholder="Status"
                size="small"
                className="w-full"
                value={filterStatus === "all" ? undefined : filterStatus}
                onChange={(v) => { setFilterStatus(v ?? "all"); setPage(1); }}
                options={ROOM_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))}
              />
            </div>
            <div className="w-full sm:w-[110px]">
              <Select
                allowClear
                placeholder="Floor"
                size="small"
                className="w-full"
                value={filterFloor === "all" ? undefined : filterFloor}
                onChange={(v) => { setFilterFloor(v ?? "all"); setPage(1); }}
                options={floorOptions.map((f) => ({ value: f, label: String(f) }))}
              />
            </div>
            <div className="w-full sm:w-[160px]">
              <Select
                allowClear
                placeholder="Room type"
                size="small"
                className="w-full"
                showSearch
                optionFilterProp="label"
                value={filterRoomType === "all" ? undefined : filterRoomType}
                onChange={(v) => { setFilterRoomType(v ?? "all"); setPage(1); }}
                options={roomTypeOptions}
              />
            </div>
            <div className="relative w-full sm:w-48">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`} />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search room, type…"
                className={searchCls}
              />
            </div>
          </div>
        </div>

        <Table
          rowKey="id"
          size="small"
          loading={loading}
          rowSelection={rowSelection}
          columns={columns}
          dataSource={rooms}
          pagination={{
            current: page,
            pageSize: PER_PAGE,
            total,
            showSizeChanger: false,
            onChange: (p) => setPage(p),
            showTotal: (t) => `${t} records`,
          }}
          scroll={{ x: 1100 }}
        />
      </div>

      <Modal
        title={<span className={titleCls} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>Edit Room</span>}
        open={modal}
        centered
        width="min(520px, calc(100vw - 2rem))"
        onOk={handleSave}
        onCancel={() => setModal(false)}
        confirmLoading={saving}
        okText="Save"
        okButtonProps={{ className: roomModalOkClass() }}
        cancelButtonProps={{ className: roomModalCancelClass(dark) }}
        className={dark ? "[&_.ant-modal-content]:!bg-gray-800 [&_.ant-modal-header]:!bg-gray-800 [&_.ant-modal-close]:!text-gray-300" : ""}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="room_number" label="Room Number" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="floor" label="Floor"><InputNumber className="w-full" /></Form.Item>
          <Form.Item name="price_per_night" label="Price/Night"><InputNumber className="w-full" prefix="$" /></Form.Item>
          <Form.Item
            name="discount_percent"
            label="Discount (%)"
            tooltip="Leave empty to inherit the room type discount."
            rules={[{ type: "number", min: 0, max: MAX_DISCOUNT_PERCENT, message: "Discount must be between 0 and 100." }]}
          >
            <InputNumber min={0} max={MAX_DISCOUNT_PERCENT} step={0.5} className="w-full" suffix="%" placeholder="Inherit from room type" />
          </Form.Item>
          <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select options={ROOM_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))} />
          </Form.Item>
          <Form.Item name="notes" label="Notes"><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>
      <ConfirmDialog
        open={!!confirm}
        dark={dark}
        title="Delete Room"
        message={confirm ? `Are you sure you want to delete room ${confirm.room.room_number}?` : ""}
        sub="This action cannot be undone."
        confirmText="Yes, Delete"
        cancelText="Cancel"
        danger
        loading={!!confirm?.loading}
        onConfirm={handleDelete}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}