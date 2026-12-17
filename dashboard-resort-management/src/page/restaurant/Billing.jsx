import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MdSearch, MdPrint, MdPayment } from "react-icons/md";
import { Button, Select, message, Spin } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import { request } from "../../util/request";
import { useBrandingStore } from "../../store/useBrandingStore";
import { asList } from "../../util/asList";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import PrintPortal from "../Payment/PrintPortal";
import RestaurantBillReceipt from "./RestaurantBillReceipt";

const PAGE_SIZE = 8;

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "paid", label: "Paid" },
  { value: "unpaid", label: "Unpaid" },
  { value: "void", label: "Void" },
];

const STATUS_STYLE = {
  Paid: { dot: "bg-green-500", light: "bg-green-50 text-green-700 ring-green-200", dark: "bg-green-900/40 text-green-400 ring-green-700" },
  Unpaid: { dot: "bg-yellow-500", light: "bg-yellow-50 text-yellow-700 ring-yellow-200", dark: "bg-yellow-900/40 text-yellow-400 ring-yellow-700" },
  Void: { dot: "bg-red-500", light: "bg-red-50 text-red-700 ring-red-200", dark: "bg-red-900/40 text-red-400 ring-red-700" },
};

function displayStatus(apiStatus) {
  const s = String(apiStatus ?? "unpaid").toLowerCase();
  if (s === "paid") return "Paid";
  if (s === "cancelled") return "Void";
  return "Unpaid";
}

function apiStatusFromFilter(filter) {
  if (filter === "void") return "cancelled";
  if (filter === "all") return null;
  return filter;
}

function orderItems(order) {
  return order?.order_items ?? order?.orderItems ?? [];
}

function mapBill(row) {
  const order = row.order ?? {};
  const table = order.restaurant_table ?? order.restaurantTable;
  const user = order.user;
  const items = orderItems(order);
  const rooms = order.booking?.rooms;
  let tableLabel = "—";
  if (table?.table_number) tableLabel = `T${table.table_number}`;
  else if (Array.isArray(rooms) && rooms.length) {
    const nums = rooms.map((r) => r.room_number).filter(Boolean).join(", ");
    if (nums) tableLabel = `Room ${nums}`;
  }

  return {
    id: row.id,
    billNumber: row.bill_number ?? `#${row.id}`,
    foodOrderId: row.food_order_id,
    subtotal: Number(row.subtotal ?? 0),
    tax: Number(row.tax ?? 0),
    discount: Number(row.discount ?? 0),
    total: Number(row.total ?? 0),
    status: row.status ?? "unpaid",
    displayStatus: displayStatus(row.status),
    paymentMethod: row.payment_method,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    tableLabel,
    guest: user?.name ?? user?.email ?? order?.note ?? "—",
    itemCount: items.length,
    order,
    raw: row,
  };
}

function isSameLocalDay(iso, yyyyMmDd) {
  if (!iso || !yyyyMmDd) return true;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const [y, m, day] = yyyyMmDd.split("-").map(Number);
  return d.getFullYear() === y && d.getMonth() + 1 === m && d.getDate() === day;
}

function todayIso() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function BadgeWithDot({ status, dark }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.Unpaid;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}

export default function Billing() {
  const dark = useDarkMode();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState(todayIso());
  const [page, setPage] = useState(1);
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [printBill, setPrintBill] = useState(null);
  const [printLoadingId, setPrintLoadingId] = useState(null);
  const resortName = useBrandingStore((s) => s.resortName);
  const logoUrl = useBrandingStore((s) => s.logoUrl);
  const refreshBranding = useBrandingStore((s) => s.refreshBranding);
  const [brandMeta, setBrandMeta] = useState({ address: "", phone: "" });

  useEffect(() => {
    refreshBranding();
    request("admin/settings/general", "get").then((res) => {
      if (res?.errors) return;
      const row = res?.data ?? res;
      setBrandMeta({
        address: row?.address ?? row?.resort_address ?? "",
        phone: row?.phone ?? row?.resort_phone ?? "",
      });
    });
  }, [refreshBranding]);

  const brand = {
    name: resortName,
    logoUrl,
    address: brandMeta.address,
    phone: brandMeta.phone,
  };

  const loadBills = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    request(withBranchScope("admin/restaurant-bills", selectedBranchId), "get")
      .then((res) => {
        if (res?.errors) {
          setData([]);
          setLoadError(res.errors.message ?? "Could not load bills.");
          message.error(res.errors.message ?? "Could not load bills.");
        } else {
          setData(asList(res).map(mapBill));
        }
        setLoading(false);
      })
      .catch(() => {
        setData([]);
        setLoadError("Could not load bills.");
        setLoading(false);
      });
  }, [selectedBranchId]);

  useEffect(() => {
    setPage(1);
    loadBills();
  }, [loadBills]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const apiStatus = apiStatusFromFilter(statusFilter);
    return data.filter((b) => {
      if (apiStatus && String(b.status).toLowerCase() !== apiStatus) return false;
      if (dateFilter && !isSameLocalDay(b.createdAt, dateFilter)) return false;
      if (!q) return true;
      return (
        b.billNumber.toLowerCase().includes(q)
        || b.guest.toLowerCase().includes(q)
        || b.tableLabel.toLowerCase().includes(q)
        || b.displayStatus.toLowerCase().includes(q)
      );
    });
  }, [data, search, statusFilter, dateFilter]);

  const stats = useMemo(() => {
    const todayRows = data.filter((b) => isSameLocalDay(b.createdAt, todayIso()));
    const sum = (rows) => rows.reduce((s, b) => s + b.total, 0);
    return {
      billedToday: sum(todayRows),
      paidToday: sum(todayRows.filter((b) => String(b.status).toLowerCase() === "paid")),
      unpaidToday: sum(todayRows.filter((b) => String(b.status).toLowerCase() === "unpaid")),
    };
  }, [data]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handlePrint = async (bill) => {
    setPrintLoadingId(bill.id);
    try {
      const res = await request(`admin/restaurant-bills/${bill.id}`, "get");
      if (res?.errors) {
        message.error(res.errors.message ?? "Could not load bill for printing.");
        return;
      }
      let detail = res?.data ?? res;
      const orderId = detail.food_order_id ?? bill.foodOrderId;
      if (orderId && !orderItems(detail.order).length) {
        const orderRes = await request(`admin/food-orders/${orderId}`, "get");
        if (!orderRes?.errors) {
          detail = { ...detail, order: orderRes?.data ?? orderRes };
        }
      }
      setPrintBill(detail);
    } finally {
      setPrintLoadingId(null);
    }
  };

  useEffect(() => {
    if (!printBill) return undefined;
    const t = setTimeout(() => window.print(), 450);
    return () => clearTimeout(t);
  }, [printBill]);

  useEffect(() => {
    const clear = () => setPrintBill(null);
    window.addEventListener("afterprint", clear);
    return () => window.removeEventListener("afterprint", clear);
  }, []);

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
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 no-print ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <h2 className={`text-[26px] font-bold mb-5 ${titleCls}`}>Restaurant Billing</h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        {[
          { label: "Total Billed Today", value: stats.billedToday, color: "#1677ff" },
          { label: "Paid", value: stats.paidToday, color: "#52c41a" },
          { label: "Unpaid", value: stats.unpaidToday, color: "#faad14" },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl border p-4 ${card}`}>
            <p className={`text-xs font-medium uppercase tracking-wide mb-1 ${subText}`}>{s.label}</p>
            <p className="text-2xl font-bold" style={{ color: s.color }}>
              ${s.value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        ))}
      </div>

      {loadError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between">
          <span>{loadError}</span>
          <Button onClick={loadBills} className="text-red-700 font-medium">Retry</Button>
        </div>
      )}

      <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
        <div className={`px-6 py-4 border-b flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${cardHdr}`}>
          <div className="flex items-center gap-2">
            <span className={`text-[18px] font-semibold ${titleCls}`}>Bills</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-[#FF6B00]/10 text-[#102A43] ring-[#FF6B00]/20"}`}>
              {filtered.length} bills
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={statusFilter}
              onChange={(v) => { setStatusFilter(v); setPage(1); }}
              options={STATUS_OPTIONS}
              className="min-w-[130px]"
            />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => { setDateFilter(e.target.value); setPage(1); }}
              className={searchCls.replace("w-48", "w-[9.5rem] pl-3")}
            />
            <Button
              type="text"
              size="small"
              onClick={() => { setDateFilter(""); setPage(1); }}
              className={subText}
            >
              All dates
            </Button>
            <div className="relative">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`} />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search bill, guest…"
                className={searchCls}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto relative min-h-[120px]">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/5">
              <Spin />
            </div>
          )}
          <table className={`min-w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                {["No.", "Bill #", "Table", "Guest", "Items", "Subtotal", "Tax", "Total", "Status", "Action"].map((h) => (
                  <th key={h} className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText} ${h === "No." ? "w-12 px-4" : ""} ${h === "Action" ? "text-center" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {!loading && pageItems.length === 0 ? (
                <tr><td colSpan={10} className={`py-16 text-center text-sm ${subText}`}>No bills found</td></tr>
              ) : pageItems.map((b, idx) => (
                <tr key={b.id} className={`transition-colors ${rowHover}`}>
                  <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>{(page - 1) * PAGE_SIZE + idx + 1}</td>
                  <td className={`px-6 py-4 text-sm font-medium ${titleCls}`}>{b.billNumber}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>{b.tableLabel}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>{b.guest}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>{b.itemCount}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>${b.subtotal.toFixed(2)}</td>
                  <td className={`px-6 py-4 text-sm ${cellText}`}>${b.tax.toFixed(2)}</td>
                  <td className={`px-6 py-4 text-sm font-semibold ${titleCls}`}>${b.total.toFixed(2)}</td>
                  <td className="px-6 py-4 whitespace-nowrap"><BadgeWithDot status={b.displayStatus} dark={dark} /></td>
                  <td className="px-4 py-4 text-center">
                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                      {String(b.status).toLowerCase() === "unpaid" && (
                        <Link
                          to={`/restaurant/payments?search=${encodeURIComponent(b.billNumber)}&status=pending`}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-green-900/40 text-green-400 hover:bg-green-900/70" : "bg-green-50 text-green-700 hover:bg-green-100"}`}
                        >
                          <MdPayment size={14} /> Pay
                        </Link>
                      )}
                      <Button
                        loading={printLoadingId === b.id}
                        onClick={() => handlePrint(b)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${dark ? "bg-gray-700 text-gray-300 hover:bg-gray-600" : "bg-[#F5F8FC] text-[#486581] hover:bg-[#E8EEF4]"}`}
                      >
                        <MdPrint size={14} /> Print
                      </Button>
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
      </div>

      <PrintPortal active={!!printBill}>
        <RestaurantBillReceipt bill={printBill} brand={brand} />
      </PrintPortal>
    </div>
  );
}