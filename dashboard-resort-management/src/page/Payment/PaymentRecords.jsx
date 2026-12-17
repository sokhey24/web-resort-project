/**
 * PaymentRecords.jsx
 * Standalone Payment Records page — full production implementation.
 *
 * Features:
 *  - Payment Records table (9 columns as specified)
 *  - Status filter pills + search
 *  - Summary stat cards (collected / pending / refunded)
 *  - Date filter
 *  - ActionDropdown per row (permission-gated, status-aware)
 *  - PaymentDetailModal (View / Print / PDF / Download)
 *  - Pagination
 *  - Empty state, loading state, error state
 *  - Dark theme support (inherits from DarkModeContext)
 *  - Print workflow: Print → PaymentReceiptPDF via window.print()
 *  - PDF workflow: backend generates & stores PDF, frontend downloads
 *  - Audit log: logged on backend per action
 */

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Spin, Button, message, Dropdown } from "antd";
import { CaretDownOutlined, CaretUpOutlined, EllipsisOutlined } from "@ant-design/icons";
import { useDarkMode }   from "../../util/DarkModeContext";
import { request, isRequestAborted } from "../../util/request";
import usePermission      from "../../util/usePermission";
import useCatalogData from "../../hooks/useCatalogData";
import { useBranchStore } from "../../store/useBranchStore";
import PaymentFiltersBar from "./PaymentFiltersBar";
import PaymentActionModals from "./PaymentActionModals";
import ReconcilePaymentDialog from "./ReconcilePaymentDialog";
import RefundConfirmDialog from "./RefundConfirmDialog";
import { usePaymentReceipt } from "../../hooks/usePaymentReceipt";
import {
  PAY_PAGE_SIZE,
  PAY_STATUS,
  PAYMENT_STATUS_META,
  effectivePaymentStatus,
  paymentIsRefundable,
  fmtAmt, methodLabel, roomSummary, bookingCode, orderCode, tableSummary, venueName, sourceLabel, buildPaymentQuery,
  asList, paginationFrom,
} from "./paymentHelpers";

function PaymentRowActions({
  payment,
  dark,
  canDelete,
  canReconcile,
  onView,
  onReconcile,
  onDelete,
  onRefunded,
}) {
  const { can } = usePermission();
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const { pdfBusy, generatePdf } = usePaymentReceipt();
  const needsReconcile = effectivePaymentStatus(payment) === PAY_STATUS.RECONCILIATION_NEEDED;
  const showReconcile = needsReconcile && canReconcile;

  const menuItems = useMemo(() => {
    const items = [];
    if (can("payments.print")) {
      items.push({ key: "print", label: "Print Receipt" });
    }
    if (can("payments.pdf")) {
      items.push({ key: "download", label: "Download PDF" });
    }
    if (paymentIsRefundable(payment) && can("payments.refund")) {
      items.push({ key: "refund", label: "Issue Refund" });
    }
    if (canDelete && can("payments.delete")) {
      items.push({ key: "delete", label: "Delete Record", danger: true });
    }
    return items;
  }, [payment, can, canDelete]);

  const onMenuClick = async ({ key }) => {
    if (key === "print") {
      onView(payment, "print");
      return;
    }
    if (key === "download") {
      await generatePdf(payment.id, payment.payment_id, {
        download: true,
        messageKey: "pdf_row",
      });
      return;
    }
    if (key === "refund") {
      if (paymentIsRefundable(payment)) setRefundOpen(true);
      return;
    }
    if (key === "delete") {
      onDelete(payment);
    }
  };

  const submitRefund = async ({ refund_amount, reason }) => {
    setRefundBusy(true);
    message.loading({ content: "Processing refund…", key: "refund_row" });
    const res = await request(`admin/payments/${payment.id}/refund`, "post", { refund_amount, reason });
    setRefundBusy(false);
    if (res?.errors) {
      message.error({ content: res.errors.message ?? "Refund failed.", key: "refund_row" });
      return;
    }
    message.success({ content: "Refund processed.", key: "refund_row" });
    setRefundOpen(false);
    onRefunded?.();
  };

  const viewBtnCls = dark
    ? "bg-blue-900/40 text-blue-400 hover:!bg-blue-900/70 border-0"
    : "bg-blue-50 text-blue-600 hover:!bg-blue-100 border-0";
  const reconcileBtnCls = dark
    ? "bg-amber-900/40 text-amber-300 hover:!bg-amber-900/70 border border-amber-700"
    : "bg-amber-50 text-amber-800 hover:!bg-amber-100 border border-amber-200";

  return (
    <>
      <div className="flex flex-nowrap items-center justify-center gap-1 max-w-[240px] mx-auto">
        <Button
          type="default"
          size="small"
          onClick={() => onView(payment)}
          className={`shrink-0 !text-xs font-medium whitespace-nowrap ${viewBtnCls}`}
        >
          View / មើល
        </Button>
        {showReconcile && (
          <Button
            type="default"
            size="small"
            onClick={() => onReconcile(payment)}
            className={`shrink-0 !text-xs font-medium whitespace-nowrap max-xl:!px-2 ${reconcileBtnCls}`}
          >
            <span className="hidden xl:inline">Reconcile / ដោះស្រាយ</span>
            <span className="xl:hidden">Reconcile</span>
          </Button>
        )}
        {menuItems.length > 0 && (
          <Dropdown
            menu={{ items: menuItems, onClick: onMenuClick }}
            trigger={["click"]}
            placement="bottomRight"
          >
            <Button
              type="text"
              size="small"
              icon={<EllipsisOutlined />}
              loading={pdfBusy}
              aria-label="More payment actions"
              className={`shrink-0 ${showReconcile ? "max-xl:!hidden" : ""} ${dark ? "text-gray-400 hover:!text-gray-200" : ""}`}
            />
          </Dropdown>
        )}
      </div>
      <RefundConfirmDialog
        open={refundOpen}
        payment={payment}
        dark={dark}
        loading={refundBusy}
        onConfirm={submitRefund}
        onCancel={() => !refundBusy && setRefundOpen(false)}
      />
    </>
  );
}

export const STATUS_MAP = {
  ...PAYMENT_STATUS_META,
  reconciliation_needed: {
    label: "Needs Reconciliation",
    labelKm: "ការទូទាត់ត្រូវផ្ទៀងផ្ទាត់",
    color: "amber",
    light: "bg-amber-100 text-amber-800 border border-amber-300",
    dark: "bg-amber-900/30 text-amber-300 border border-amber-700",
    badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-300 dark:border-amber-700",
  },
};

function SortableTh({ label, field, sortBy, sortDir, onSort, className }) {
  const active = sortBy === field;
  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1 uppercase tracking-wider font-medium hover:opacity-80 transition-opacity"
      >
        {label}
        <span className="inline-flex flex-col text-[10px] leading-none">
          <CaretUpOutlined className={active && sortDir === "asc" ? "text-[#FF6B00]" : "opacity-35"} />
          <CaretDownOutlined className={active && sortDir === "desc" ? "text-[#FF6B00]" : "opacity-35"} />
        </span>
      </button>
    </th>
  );
}

function cycleSortField(field, sortBy, sortDir) {
  if (sortBy !== field) return { sortBy: field, sortDir: "desc" };
  if (sortDir === "desc") return { sortBy: field, sortDir: "asc" };
  return { sortBy: null, sortDir: "desc" };
}

export function StatusBadge({ value, dark, showKm = false }) {
  const key = value?.toLowerCase() ?? "pending";
  const s = STATUS_MAP[key] ?? STATUS_MAP.pending;
  const label = showKm && s.labelKm
    ? s.labelKm
    : (s.label ?? value?.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) ?? "—");
  const cls = s.badgeClass ?? (dark ? s.dark : s.light);
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label}
    </span>
  );
}

// ── Main Component ─────────────────────────────────────────────
export default function PaymentListPage({ source = "resort", title = "Payment", embedded = false }) {
  const dark = useDarkMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useBranchStore((s) => s.setSelectedBranchId);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);
  const branchFromUrlApplied = useRef(false);
  const { canAny, can } = usePermission();
  const isRestaurant = source === "restaurant";
  const isAll = source === "all";

  const [payments,     setPayments]     = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);
  const [filter, setFilter] = useState(() => {
    if (embedded) {
      return { date: null, month: null, year: null };
    }
    return {
      date: searchParams.get("date") || null,
      month: searchParams.get("month") || null,
      year: searchParams.get("year") || null,
    };
  });
  const [searchInput,  setSearchInput]  = useState(() => (embedded ? "" : (searchParams.get("search") ?? "")));
  const [search,       setSearch]       = useState(() => (embedded ? "" : (searchParams.get("search") ?? "").trim()));
  const [statusFilter, setStatusFilter] = useState(() => (embedded ? "all" : (searchParams.get("status") ?? "all")));
  const [methodFilter, setMethodFilter] = useState(() => (embedded ? "" : (searchParams.get("method") ?? "")));
  const [resortId,     setResortId]     = useState(() => {
    if (embedded) return undefined;
    const r = searchParams.get("resort");
    return r ? Number(r) : undefined;
  });
  const { resorts } = useCatalogData({ autoFetch: false });
  const [page,         setPage]         = useState(() => {
    if (embedded) return 1;
    const p = Number.parseInt(searchParams.get("page") ?? "1", 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  });
  const [perPage]      = useState(PAY_PAGE_SIZE);
  const [meta,         setMeta]         = useState({ current: 1, last: 1, total: 0, from: 0, to: 0 });
  const [stats,        setStats]        = useState({ collected: 0, pending: 0, refunded: 0, reconciliation_count: 0 });
  const [detailId,     setDetailId]     = useState(null);
  const [detailData,   setDetailData]   = useState(null);
  const [autoPrint,    setAutoPrint]    = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting,     setDeleting]     = useState(false);
  const [reconcileTarget, setReconcileTarget] = useState(null);
  const [sortBy, setSortBy] = useState(null);
  const [sortDir, setSortDir] = useState("desc");

  useEffect(() => {
    const t = setTimeout(() => {
      const next = searchInput.trim();
      setSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (embedded || branchScopeLocked || branchFromUrlApplied.current) return;
    const branch = searchParams.get("branch");
    if (branch) {
      const id = Number(branch);
      if (Number.isFinite(id)) setSelectedBranchId(id);
    }
    branchFromUrlApplied.current = true;
  }, [embedded, branchScopeLocked, searchParams, setSelectedBranchId]);

  useEffect(() => {
    if (embedded) return;
    const params = new URLSearchParams();
    if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
    if (search.trim()) params.set("search", search.trim());
    if (selectedBranchId != null) params.set("branch", String(selectedBranchId));
    if (page > 1) params.set("page", String(page));
    if (methodFilter) params.set("method", methodFilter);
    if (resortId != null && resortId !== "") params.set("resort", String(resortId));
    if (filter.date) params.set("date", filter.date);
    if (filter.month) params.set("month", filter.month);
    if (filter.year) params.set("year", filter.year);
    setSearchParams(params, { replace: true });
  }, [embedded, statusFilter, search, selectedBranchId, page, methodFilter, resortId, filter, setSearchParams]);

  const load = useCallback(({ signal } = {}) => {
    setLoading(true);
    setError(null);
    const qs = buildPaymentQuery({
      page, perPage, search, status: statusFilter, method: methodFilter, resortId, branchId: selectedBranchId, filter, source, sortBy, sortDir,
    });
    return request(`admin/payments?${qs}`, "get", {}, { signal }).then((res) => {
      if (isRequestAborted(res)) return;
      if (res?.errors) {
        setPayments([]);
        setError(res.errors.message ?? "Unable to load payments.");
      } else {
        setPayments(asList(res));
        setMeta(paginationFrom(res));
        if (res?.stats) setStats(res.stats);
      }
      setLoading(false);
    });
  }, [page, perPage, search, statusFilter, methodFilter, resortId, selectedBranchId, filter, source, sortBy, sortDir]);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

  const handleSortColumn = (field) => {
    const next = cycleSortField(field, sortBy, sortDir);
    setSortBy(next.sortBy);
    setSortDir(next.sortDir);
    setPage(1);
  };

  const handleFilter = (f) => { setFilter(f); setPage(1); };

  const totalCollected = stats.collected;
  const totalPending   = stats.pending;
  const totalRefunded  = stats.refunded;
  const reconciliationCount = stats.reconciliation_count ?? 0;
  const reconciliationQueueActive = statusFilter === PAY_STATUS.RECONCILIATION_NEEDED;
  const canView = canAny("payments.view", "resort.payments.view", "restaurant.billing.view", "admin.reports.view");
  // Deleting is a financial mutation: read-only reporting roles (admin.reports.view) must not get it.
  const canDelete = can("payments.delete");
  const canReconcile = can("payments.reconcile");

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await request(`admin/payments/${deleteTarget.id}`, "delete");
    setDeleting(false);
    if (res?.errors) {
      message.error(res.errors.message ?? "Unable to delete payment.");
      return;
    }
    message.success("Payment deleted.");
    if (detailId === deleteTarget.id) closeView();
    setDeleteTarget(null);
    load();
  };

  const openView = (pay, mode) => {
    if (!pay?.id) return;
    setAutoPrint(mode === "print");
    setDetailId(pay.id);
    setDetailData(pay);
    request(`admin/payments/${pay.id}`, "get").then((res) => {
      if (res?.errors) {
        message.error(res.errors.message ?? "Unable to load payment.");
        closeView();
        return;
      }
      const detail = res?.data ?? res;
      if (detail && typeof detail === "object" && !detail.errors) {
        setDetailData(detail);
      }
    });
  };
  const closeView = () => { setDetailId(null); setDetailData(null); setAutoPrint(false); };

  // ── Style tokens ──────────────────────────────────────────
  const card      = dark ? "bg-gray-800 border-gray-700"  : "bg-white border-[#D9E2EC]";
  const cardHdr   = dark ? "border-gray-700"               : "border-[#D9E2EC]";
  const titleCls  = dark ? "text-gray-100"                 : "text-[#102A43]";
  const subText   = dark ? "text-gray-400"                 : "text-[#486581]";
  const thead     = dark ? "bg-gray-700/60"                : "bg-[#F5F8FC]";
  const thText    = dark ? "text-gray-400"                 : "text-[#486581]";
  const tbody     = dark ? "bg-gray-800 divide-gray-700"   : "bg-white divide-[#D9E2EC]";
  const rowHover  = dark ? "hover:bg-gray-700/50"          : "hover:bg-[#F5F8FC]";
  const cellText  = dark ? "text-gray-300"                 : "text-[#486581]";
  const cellMuted = dark ? "text-[#829AB1]"                : "text-[#829AB1]";
  const divider   = dark ? "divide-gray-700"               : "divide-[#D9E2EC]";
  const colCount = isAll ? 13 : 12;
  const emptyCopy = isRestaurant
    ? "No restaurant payment records found."
    : isAll
      ? "No payment records found."
      : "No resort payment records found.";
  const searchPlaceholder = isRestaurant
    ? "Search ID, guest, order…"
    : isAll
      ? "Search ID, guest, booking, order…"
      : "Search ID, guest, booking…";
  const tableTitle = isRestaurant ? "Restaurant payments" : isAll ? "All payments" : "Resort payments";
  const pageBtn   = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold text-[#486581] hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  const wrapCls = embedded
    ? ""
    : `min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`;

  return (
    <div className={wrapCls} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      {!embedded && <h2 className={`text-[26px] font-bold mb-5 ${titleCls}`}>{title}</h2>}
      <PaymentFiltersBar
        dark={dark}
        loading={loading}
        stats={{ collected: totalCollected, pending: totalPending, refunded: totalRefunded, reconciliation_count: reconciliationCount }}
        reconciliationQueueActive={reconciliationQueueActive}
        onReconciliationQueueToggle={() => {
          setStatusFilter((prev) => (prev === PAY_STATUS.RECONCILIATION_NEEDED ? "all" : PAY_STATUS.RECONCILIATION_NEEDED));
          setPage(1);
        }}
        filter={filter}
        onFilterChange={handleFilter}
        tableTitle={tableTitle}
        metaTotal={meta.total}
        resorts={resorts}
        resortId={resortId}
        onResortChange={(v) => { setResortId(v); setPage(1); }}
        methodFilter={methodFilter}
        onMethodChange={(v) => { setMethodFilter(v); setPage(1); }}
        statusFilter={statusFilter}
        onStatusChange={(s) => { setStatusFilter(s); setPage(1); }}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        searchPlaceholder={searchPlaceholder}
      >
        <div className="overflow-x-auto">
          <table className={`min-w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider w-10 ${thText}`}>#</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Payment ID</th>
                {isAll && <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Source</th>}
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>{isRestaurant ? "Order ID" : isAll ? "Booking / Order" : "Booking ID"}</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Guest</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>{isRestaurant ? "Restaurant" : "Resort"}</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>{isRestaurant ? "Table" : isAll ? "Room / Table" : "Room(s)"}</th>
                <SortableTh label="Amount" field="amount" sortBy={sortBy} sortDir={sortDir} onSort={handleSortColumn} className={`px-4 py-3 text-left text-xs ${thText}`} />
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Method</th>
                <SortableTh label="Status" field="status" sortBy={sortBy} sortDir={sortDir} onSort={handleSortColumn} className={`px-4 py-3 text-left text-xs ${thText}`} />
                <SortableTh label="Date" field="paid_at" sortBy={sortBy} sortDir={sortDir} onSort={handleSortColumn} className={`px-4 py-3 text-left text-xs ${thText}`} />
                {/* <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Txn ID</th> */}
                <th className={`px-4 py-3 text-center text-xs font-medium uppercase tracking-wider ${thText}`}>Action</th>
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {/* Loading */}
              {loading && (
                <tr>
                    <td colSpan={colCount} className={`py-16 text-center ${subText}`}>
                    <Spin size="large" />
                    <p className="mt-3 text-sm">Loading payment records…</p>
                  </td>
                </tr>
              )}

              {/* Error */}
              {!loading && error && (
                <tr>
                    <td colSpan={colCount} className="py-16 text-center">
                    <div className="text-red-500 text-sm mb-2">⚠ {error}</div>
                    <Button onClick={() => load()} className={`text-xs ${dark ? "text-blue-400" : "text-blue-600"}`}>
                      Retry
                    </Button>
                  </td>
                </tr>
              )}

              {/* Empty */}
              {!loading && !error && payments.length === 0 && (
                <tr>
                  <td colSpan={colCount} className={`py-16 text-center text-sm ${subText}`}>
                    {emptyCopy}
                  </td>
                </tr>
              )}

              {!loading && !error && payments.map((p, idx) => (
                <tr key={p.id} className={`transition-colors ${rowHover}`}>
                  <td className={`px-4 py-3 text-sm ${cellMuted}`}>
                    {(meta.from || ((page - 1) * PAY_PAGE_SIZE + 1)) + idx}
                  </td>
                  <td className={`px-4 py-3 text-sm font-medium font-mono ${titleCls}`}>
                    {p.payment_id ?? `PAY-${p.id}`}
                  </td>
                  {isAll && (
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        p.source === "restaurant"
                          ? dark ? "bg-orange-900/40 text-orange-400" : "bg-orange-50 text-orange-700"
                          : dark ? "bg-blue-900/40 text-blue-400" : "bg-blue-50 text-blue-700"
                      }`}>{sourceLabel(p)}</span>
                    </td>
                  )}
                  <td className={`px-4 py-3 text-sm font-mono ${cellText}`}>
                    {p.source === "restaurant" ? orderCode(p) : bookingCode(p)}
                  </td>
                  <td className={`px-4 py-3 text-sm ${cellText}`}>{p.guest?.name ?? "—"}</td>
                  <td className={`px-4 py-3 text-sm ${cellText}`}>{venueName(p)}</td>
                  <td className={`px-4 py-3 text-sm ${cellText}`}>
                    {p.source === "restaurant" ? tableSummary(p) : roomSummary(p)}
                  </td>
                  <td className={`px-4 py-3 text-sm font-semibold ${dark ? "text-green-400" : "text-green-700"}`}>
                    {fmtAmt(p.amount)}
                  </td>
                  <td className={`px-4 py-3 text-sm ${cellText}`}>{methodLabel(p.payment_method ?? p.method)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge value={effectivePaymentStatus(p)} dark={dark} />
                  </td>
                  <td className={`px-4 py-3 text-sm whitespace-nowrap ${cellText}`}>
                    {p.paid_at
                      ? new Date(p.paid_at).toLocaleDateString("en-US", {
                          day: "2-digit", month: "short", year: "numeric",
                        })
                      : "—"}
                  </td>
                  {/* <td className={`px-4 py-3 text-xs font-mono ${cellMuted}`}>{p.transaction_id ?? "—"}</td> */}
                  <td className="px-4 py-3 text-center whitespace-nowrap min-w-[140px]">
                    {canView ? (
                      <PaymentRowActions
                        payment={p}
                        dark={dark}
                        canDelete={canDelete}
                        canReconcile={canReconcile}
                        onView={openView}
                        onReconcile={setReconcileTarget}
                        onDelete={setDeleteTarget}
                        onRefunded={load}
                      />
                    ) : (
                      <span className={`text-xs ${subText}`}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!loading && !error && meta.total > 0 && (
          <div className={`px-6 py-3 border-t flex items-center justify-between text-sm ${cardHdr} ${subText}`}>
            <span>
              Page {meta.current} of {meta.last} · {meta.total} record{meta.total !== 1 ? "s" : ""}
            </span>
            <div className="flex items-center gap-1">
              <Button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className={pageBtn}
              >
                Previous
              </Button>
              {Array.from({ length: Math.min(meta.last, 7) }, (_, i) => i + 1).map(pg => (
                <Button
                  key={pg}
                  onClick={() => setPage(pg)}
                  className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                    page === pg
                      ? "bg-[#FF6B00] text-white"
                      : dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#486581]"
                  }`}
                >
                  {pg}
                </Button>
              ))}
              <Button
                onClick={() => setPage(p => Math.min(meta.last, p + 1))}
                disabled={page >= meta.last}
                className={pageBtn}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </PaymentFiltersBar>

      <ReconcilePaymentDialog
        open={Boolean(reconcileTarget)}
        payment={reconcileTarget}
        dark={dark}
        onClose={() => setReconcileTarget(null)}
        onResolved={() => {
          setReconcileTarget(null);
          load();
        }}
      />

      <PaymentActionModals
        dark={dark}
        detailId={detailId}
        detailData={detailData}
        autoPrint={autoPrint}
        onCloseDetail={closeView}
        onPaymentUpdated={load}
        deleteTarget={deleteTarget}
        deleting={deleting}
        onConfirmDelete={confirmDelete}
        onCancelDelete={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
