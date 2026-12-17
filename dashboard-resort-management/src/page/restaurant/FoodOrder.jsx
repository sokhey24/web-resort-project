import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Form, Select, message, Button, Tag } from "antd";
import { EyeOutlined } from "@ant-design/icons";
import { MdSearch, MdEdit, MdDelete } from "react-icons/md";
import { request } from "../../util/request";
import config from "../../util/config";
import { useDarkMode } from "../../util/DarkModeContext";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import usePermission from "../../util/usePermission";
import useRole from "../../util/useRole";
import { playNotificationChime } from "../../util/notificationSound";
import ConfirmDialog from "../../components/ConfirmDialog";

const { Option } = Select;
const PAGE_SIZE = 8;
const API_PAGE_SIZE = 20;
const STATUSES = ["all", "pending", "preparing", "served", "completed", "cancelled"];
/** Kitchen / expo stages where cancelling wastes prep (served = ready / out for delivery). */
const KITCHEN_BLOCK_CANCEL = ["preparing", "ready", "served"];

const CANCEL_REASONS = [
  { value: "guest_changed_mind", label: "Guest Changed Mind" },
  { value: "out_of_stock", label: "Out of Stock" },
  { value: "duplicate_order", label: "Duplicate Order" },
  { value: "kitchen_incident", label: "Kitchen Incident" },
  { value: "other", label: "Other" },
];

const ORDER_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "preparing", label: "Preparing" },
  { value: "served", label: "Served" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

/** Forward-only kitchen workflow (no skipping states). */
const ORDER_FLOW = {
  pending: ["pending", "preparing", "cancelled"],
  preparing: ["preparing", "served"],
  served: ["served", "completed"],
  completed: ["completed"],
  cancelled: ["cancelled"],
  ready: ["ready", "served"],
};

function allowedStatusValues(order, canOverrideKitchen) {
  const cur = order?.status ?? "pending";
  const base = [...(ORDER_FLOW[cur] ?? [cur])];
  if (canOverrideKitchen && KITCHEN_BLOCK_CANCEL.includes(cur) && !base.includes("cancelled")) {
    base.push("cancelled");
  }
  return base;
}

const STATUS_STYLE = {
  pending: { dot: "bg-yellow-500", light: "bg-yellow-50 text-yellow-700 ring-yellow-200", dark: "bg-yellow-900/40 text-yellow-400 ring-yellow-700" },
  preparing: { dot: "bg-blue-500", light: "bg-blue-50 text-blue-700 ring-blue-200", dark: "bg-blue-900/40 text-blue-400 ring-blue-700" },
  served: { dot: "bg-indigo-500", light: "bg-indigo-50 text-indigo-700 ring-indigo-200", dark: "bg-indigo-900/40 text-indigo-400 ring-indigo-700" },
  completed: { dot: "bg-green-500", light: "bg-green-50 text-green-700 ring-green-200", dark: "bg-green-900/40 text-green-400 ring-green-700" },
  cancelled: { dot: "bg-red-500", light: "bg-red-50 text-red-700 ring-red-200", dark: "bg-red-900/40 text-red-400 ring-red-700" },
};

const PAYMENT_LABELS = {
  khqr: "KHQR",
  cash: "Cash",
  card: "Card",
  room_charge: "Room charge",
  folio: "Room folio",
};

function mediaUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const base = config.image_path.replace(/\/$/, "");
  return `${base}/${String(path).replace(/^\//, "")}`;
}

function orderUser(order) {
  return order?.user ?? null;
}

function orderTable(order) {
  return order?.restaurant_table ?? order?.restaurantTable ?? null;
}

function orderItems(order) {
  return order?.order_items ?? order?.orderItems ?? [];
}

function roomNumbersFromBooking(order) {
  const booking = order?.booking;
  const rooms = booking?.rooms;
  if (!Array.isArray(rooms) || !rooms.length) return null;
  return rooms.map((r) => r.room_number).filter(Boolean).join(", ");
}

function formatPayment(method) {
  if (!method) return "—";
  const key = String(method).toLowerCase();
  return PAYMENT_LABELS[key] ?? method.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function BadgeWithDot({ status, dark }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status?.charAt(0).toUpperCase() + status?.slice(1)}
    </span>
  );
}

function FulfillmentTag({ order }) {
  const type = order?.fulfillment_type;
  if (type === "room_delivery") {
    const roomLabel = roomNumbersFromBooking(order) || "Service";
    return <Tag color="purple">Room {roomLabel}</Tag>;
  }
  const table = orderTable(order);
  if (table?.table_number) {
    return <Tag color="blue">Table {table.table_number}</Tag>;
  }
  return <Tag color="blue">Dine-in</Tag>;
}

export default function FoodOrder() {
  const dark = useDarkMode();
  const { canAny, can } = usePermission();
  const { isAdmin } = useRole();
  const canEdit = isAdmin || canAny("restaurant.orders.update", "admin.restaurant.update");
  const canDelete = isAdmin || canAny("restaurant.orders.delete", "admin.restaurant.delete");
  const canOverrideKitchen = isAdmin || can("restaurant.orders.override");
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusTab, setStatusTab] = useState("all");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const editStatus = Form.useWatch("status", form);
  const pendingCountRef = useRef(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [meta, setMeta] = useState({ current: 1, last: 1, total: 0, from: 0, to: 0 });
  const [pendingQueueTotal, setPendingQueueTotal] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback((opts = {}) => {
    const silent = opts.silent === true;
    if (!silent) setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("per_page", String(API_PAGE_SIZE));
    if (statusTab && statusTab !== "all") params.set("status", statusTab);
    if (debouncedSearch) params.set("search", debouncedSearch);
    const url = withBranchScope(`admin/food-orders?${params.toString()}`, selectedBranchId);
    request(url, "get").then((res) => {
      const next = Array.isArray(res?.data) ? res.data : [];
      if (!res?.errors) {
        if (statusTab === "pending") {
          const pendingNow = res?.meta?.total ?? next.length;
          if (pendingCountRef.current != null && pendingNow > pendingCountRef.current) {
            playNotificationChime();
          }
          pendingCountRef.current = pendingNow;
        }
        setOrders(next);
        const m = res?.meta;
        setMeta({
          current: m?.current_page ?? page,
          last: m?.last_page ?? 1,
          total: m?.total ?? next.length,
          from: m?.from ?? 0,
          to: m?.to ?? next.length,
        });
      }
      if (!silent) setLoading(false);
    });
  }, [selectedBranchId, statusTab, page, debouncedSearch]);

  const refreshPendingQueueCount = useCallback(() => {
    const params = new URLSearchParams({ status: "pending", page: "1", per_page: "1" });
    request(withBranchScope(`admin/food-orders?${params.toString()}`, selectedBranchId), "get").then((res) => {
      if (!res?.errors) {
        setPendingQueueTotal(res?.meta?.total ?? 0);
      }
    });
  }, [selectedBranchId]);

  useEffect(() => {
    pendingCountRef.current = null;
    load();
    refreshPendingQueueCount();
  }, [load, refreshPendingQueueCount]);

  useEffect(() => {
    const interval = setInterval(() => {
      load({ silent: true });
      refreshPendingQueueCount();
    }, 20_000);
    return () => clearInterval(interval);
  }, [load, refreshPendingQueueCount]);

  const advanceStatus = async (order, nextStatus) => {
    setSaving(true);
    const res = await request(`admin/food-orders/${order.id}`, "put", { status: nextStatus });
    setSaving(false);
    if (!res?.errors) {
      message.success(`Order marked ${nextStatus}`);
      load({ silent: true });
    } else {
      message.error("Failed to update order");
    }
  };

  const statusAction = (order) => {
    if (!canEdit) return null;
    if (order.status === "pending") {
      return (
        <Button
          size="small"
          onClick={() => advanceStatus(order, "preparing")}
          className="text-xs"
        >
          Accept & Start Preparing
        </Button>
      );
    }
    if (order.status === "preparing") {
      return (
        <Button size="small" onClick={() => advanceStatus(order, "served")} className="text-xs">
          Ready / Out for Delivery
        </Button>
      );
    }
    if (order.status === "served") {
      return (
        <Button size="small" onClick={() => advanceStatus(order, "completed")} className="text-xs">
          Complete Order
        </Button>
      );
    }
    return null;
  };

  const openEdit = (r) => {
    setEditing(r);
    form.setFieldsValue({ status: r.status, cancel_reason: undefined, cancel_note: "" });
    setModal(true);
  };

  const confirmDeleteOrder = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    const res = await request(`admin/food-orders/${deleteTarget.id}`, "delete");
    setDeleteBusy(false);
    if (!res?.errors) {
      message.success("Order deleted");
      setDeleteTarget(null);
      load();
    } else {
      message.error("Failed to delete");
    }
  };

  const handleSave = async () => {
    const values = await form.validateFields();
    if (
      values.status === "cancelled"
      && KITCHEN_BLOCK_CANCEL.includes(editing?.status)
      && !canOverrideKitchen
    ) {
      message.error("Cannot cancel an order that is already preparing or ready. Manager override required.");
      return;
    }
    const allowed = allowedStatusValues(editing, canOverrideKitchen);
    if (!allowed.includes(values.status)) {
      message.error("Invalid status transition for this kitchen workflow.");
      return;
    }
    const payload = { status: values.status };
    if (values.status === "cancelled") {
      const reasonLabel = CANCEL_REASONS.find((r) => r.value === values.cancel_reason)?.label ?? values.cancel_reason;
      const stamp = new Date().toISOString();
      payload.note = `[Cancelled ${stamp}] ${reasonLabel}${values.cancel_note?.trim() ? ` — ${values.cancel_note.trim()}` : ""}`;
    }
    setSaving(true);
    const res = await request(`admin/food-orders/${editing.id}`, "put", payload);
    setSaving(false);
    if (!res?.errors) { message.success("Order updated"); setModal(false); load(); }
    else message.error("Failed to update");
  };

  const serverPageCount = Math.max(1, meta.last);
  const pageItems = orders;
  const listCount = meta.total;
  const completedInView = orders.filter((o) => o.status === "completed").length;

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
  const filterBg = dark ? "bg-gray-700" : "bg-[#F5F8FC]";
  const filterBtn = dark ? "text-[#829AB1] hover:text-gray-200" : "text-[#829AB1] hover:text-[#486581]";
  const filterAct = dark ? "bg-gray-600 text-gray-100 shadow" : "bg-white text-[#102A43] shadow";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  const ticketLines = selectedOrder ? orderItems(selectedOrder) : [];
  const ticketUser = selectedOrder ? orderUser(selectedOrder) : null;

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <h2 className={`text-[26px] font-bold mb-5 ${titleCls}`}>Food Orders</h2>

      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: statusTab === "all" ? "Total Orders (page)" : `Orders (${statusTab})`, value: meta.total, color: "#1677ff" },
          { label: "Pending Queue", value: pendingQueueTotal, color: "#faad14" },
          { label: "Completed (this page)", value: completedInView, color: "#52c41a" },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl border p-4 ${card}`}>
            <p className={`text-xs font-medium uppercase tracking-wide mb-1 ${subText}`}>{s.label}</p>
            <p className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
        <div className={`px-6 py-4 border-b flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${cardHdr}`}>
          <div className="flex items-center gap-2">
            <span className={`text-[18px] font-semibold ${titleCls}`}>All Orders</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-[#FF6B00]/10 text-[#102A43] ring-[#FF6B00]/20"}`}>
              {listCount} orders
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className={`flex gap-1 rounded-lg p-1 ${filterBg}`}>
              {STATUSES.map((s) => (
                <Button
                  key={s}
                  onClick={() => { setStatusTab(s); setPage(1); }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${statusTab === s ? filterAct : filterBtn}`}
                >
                  {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
                </Button>
              ))}
            </div>
            <div className="relative">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`} />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search order, customer…"
                className={searchCls}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={`min-w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                {["No.", "Order", "Customer", "Fulfillment", "Payment", "Total", "Status", "Date", "Action"].map((h) => (
                  <th
                    key={h}
                    className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText} ${h === "No." ? "w-12 px-4" : ""} ${h === "Action" ? "text-center" : ""}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {loading ? (
                <tr><td colSpan={9} className={`py-16 text-center text-sm ${subText}`}>Loading…</td></tr>
              ) : pageItems.length === 0 ? (
                <tr><td colSpan={9} className={`py-16 text-center text-sm ${subText}`}>No orders found</td></tr>
              ) : pageItems.map((o, idx) => {
                const user = orderUser(o);
                return (
                  <tr key={o.id} className={`transition-colors ${rowHover}`}>
                    <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>{(meta.from || ((page - 1) * API_PAGE_SIZE + 1)) + idx}</td>
                    <td className="px-6 py-4">
                      <div className={`text-sm font-semibold ${titleCls}`}>{o.order_code || `#${o.id}`}</div>
                      <div className={`text-xs ${cellMuted}`}>#{o.id}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className={`text-sm ${cellText}`}>{user?.name || "Walk-in Guest"}</div>
                      {user?.phone && <div className={`text-xs ${cellMuted}`}>{user.phone}</div>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap"><FulfillmentTag order={o} /></td>
                    <td className={`px-6 py-4 text-sm ${cellText}`}>{formatPayment(o.payment_method)}</td>
                    <td className={`px-6 py-4 text-sm font-medium tabular-nums ${cellText}`}>
                      ${Number(o.total ?? 0).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap"><BadgeWithDot status={o.status} dark={dark} /></td>
                    <td className={`px-6 py-4 text-sm ${cellMuted}`}>{o.created_at?.slice(0, 10) ?? "—"}</td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        {statusAction(o)}
                        <div className="flex items-center justify-center gap-1.5">
                        <Button
                          type="text"
                          aria-label="View order ticket"
                          icon={<EyeOutlined />}
                          onClick={() => setSelectedOrder(o)}
                          className={dark ? "text-gray-300 hover:text-white" : "text-[#486581] hover:text-[#102A43]"}
                        />
                        {canEdit && (
                          <Button
                            onClick={() => openEdit(o)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-blue-900/40 text-blue-400 hover:bg-blue-900/70" : "bg-[#FFF3E8] text-[#FF6B00] hover:bg-orange-100"}`}
                          >
                            <MdEdit size={14} /> Edit
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            onClick={() => setDeleteTarget(o)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-red-900/40 text-red-400 hover:bg-red-900/70" : "bg-red-50 text-red-600 hover:bg-red-100"}`}
                          >
                            <MdDelete size={14} /> Delete
                          </Button>
                        )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className={`px-6 py-3 border-t flex items-center justify-between text-sm ${cardHdr} ${subText}`}>
          <span>Page {meta.current} of {serverPageCount} · {listCount} records</span>
          <div className="flex items-center gap-1">
            <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1 || loading} className={pageBtn}>Previous</Button>
            {Array.from({ length: Math.min(serverPageCount, 7) }, (_, i) => {
              const start = Math.max(1, Math.min(meta.current - 3, serverPageCount - 6));
              const p = start + i;
              if (p > serverPageCount) return null;
              return (
                <Button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${page === p ? "bg-[#FF6B00] text-white" : dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#486581]"}`}
                >
                  {p}
                </Button>
              );
            })}
            <Button onClick={() => setPage((p) => Math.min(serverPageCount, p + 1))} disabled={page >= serverPageCount || loading} className={pageBtn}>Next</Button>
          </div>
        </div>
      </div>

      <Modal title="Edit Order" open={modal} onOk={handleSave} onCancel={() => setModal(false)} confirmLoading={saving} okText="Save">
        <Form form={form} layout="vertical">
          {editing && KITCHEN_BLOCK_CANCEL.includes(editing.status) && (
            <p className={`text-xs mb-3 rounded-lg border px-3 py-2 ${dark ? "border-amber-700 bg-amber-950/30 text-amber-200" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
              Orders in preparation cannot be cancelled without manager approval to prevent food wastage.
            </p>
          )}
          <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select>
              {ORDER_STATUS_OPTIONS.map((opt) => {
                const allowed = allowedStatusValues(editing, canOverrideKitchen);
                const kitchenCancelBlocked =
                  opt.value === "cancelled"
                  && KITCHEN_BLOCK_CANCEL.includes(editing?.status)
                  && !canOverrideKitchen;
                return (
                  <Option
                    key={opt.value}
                    value={opt.value}
                    disabled={!allowed.includes(opt.value) || kitchenCancelBlocked}
                  >
                    {opt.label}
                    {kitchenCancelBlocked ? " (manager only)" : ""}
                  </Option>
                );
              })}
            </Select>
          </Form.Item>
          {editStatus === "cancelled" && (
            <>
              <Form.Item
                name="cancel_reason"
                label="Cancellation reason"
                rules={[{ required: true, message: "Select an audited cancellation reason." }]}
              >
                <Select placeholder="Select reason…" options={CANCEL_REASONS} />
              </Form.Item>
              <Form.Item name="cancel_note" label="Additional notes (optional)">
                <input
                  className={`w-full rounded-lg border px-3 py-2 text-sm ${dark ? "border-gray-600 bg-gray-700 text-gray-100" : "border-[#D9E2EC]"}`}
                  placeholder="Optional context for the audit log"
                />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        dark={dark}
        title="Delete food order"
        message={
          deleteTarget
            ? `Order ${deleteTarget.order_code ? `#${deleteTarget.order_code}` : `#${deleteTarget.id}`}`
            : ""
        }
        sub="This action is irreversible. The kitchen ticket and any linked payment records will be removed."
        confirmText="Delete order"
        cancelText="Keep order"
        danger
        loading={deleteBusy}
        onConfirm={confirmDeleteOrder}
        onCancel={() => !deleteBusy && setDeleteTarget(null)}
      />

      <Modal
        title={
          <span>
            Order ticket{" "}
            <span className="text-sm font-normal opacity-70">
              {selectedOrder?.order_code || (selectedOrder ? `#${selectedOrder.id}` : "")}
            </span>
          </span>
        }
        open={Boolean(selectedOrder)}
        onCancel={() => setSelectedOrder(null)}
        footer={[
          <Button key="close" onClick={() => setSelectedOrder(null)}>Close</Button>,
        ]}
        width={640}
      >
        {selectedOrder && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 items-center">
              <FulfillmentTag order={selectedOrder} />
              <Tag>{formatPayment(selectedOrder.payment_method)}</Tag>
              <BadgeWithDot status={selectedOrder.status} dark={dark} />
            </div>
            <div className={`text-sm ${dark ? "text-gray-300" : "text-[#486581]"}`}>
              <strong className={dark ? "text-gray-100" : "text-[#102A43]"}>{ticketUser?.name || "Walk-in Guest"}</strong>
              {ticketUser?.phone ? ` · ${ticketUser.phone}` : ""}
            </div>
            <ul className="divide-y divide-gray-200 dark:divide-gray-700 max-h-[360px] overflow-y-auto">
              {ticketLines.length === 0 ? (
                <li className={`py-6 text-center text-sm ${subText}`}>No line items on this order.</li>
              ) : ticketLines.map((line) => {
                const menu = line.menu_item ?? line.menuItem;
                const name = line.item_name ?? menu?.name ?? "Item";
                const qty = Number(line.quantity ?? 0);
                const unit = Number(line.unit_price ?? menu?.price ?? 0);
                const subtotal = Number(line.subtotal ?? qty * unit);
                const imgSrc = mediaUrl(menu?.image);
                return (
                  <li key={line.id ?? `${name}-${qty}`} className="flex gap-3 py-3 items-center">
                    <div className={`w-14 h-14 shrink-0 rounded-lg overflow-hidden border ${dark ? "border-gray-600 bg-gray-700" : "border-[#D9E2EC] bg-[#F5F8FC]"}`}>
                      {imgSrc ? (
                        <img src={imgSrc} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className={`w-full h-full flex items-center justify-center text-xs ${subText}`}>—</div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={`font-medium truncate ${titleCls}`}>{name}</div>
                      <div className={`text-xs ${subText}`}>Qty {qty} × ${unit.toFixed(2)}</div>
                    </div>
                    <div className={`font-semibold tabular-nums ${titleCls}`}>${subtotal.toFixed(2)}</div>
                  </li>
                );
              })}
            </ul>
            <div className={`flex justify-between pt-2 border-t text-base font-bold ${dark ? "border-gray-700 text-gray-100" : "border-[#D9E2EC] text-[#102A43]"}`}>
              <span>Order total</span>
              <span className="tabular-nums">${Number(selectedOrder.total ?? 0).toFixed(2)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
