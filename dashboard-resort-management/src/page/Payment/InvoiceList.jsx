import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Pagination, message } from "antd";
import { MdSearch, MdPrint, MdVisibility } from "react-icons/md";
import { downloadFile, request } from "../../util/request";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import { useDarkMode } from "../../util/DarkModeContext";
import { fmtDateTime } from "../../util/fmtDateTime";
import { fmtAmt } from "./paymentHelpers";
import InvoiceViewModal from "./InvoiceViewModal";
import { DateFilter } from "../FilterData/Filter_data";

const PER_PAGE = 10;
const EMPTY_DATE_FILTER = { date: null, month: null, year: null };

function renderStatusBadge(status) {
  const s = String(status || "").toLowerCase();
  if (s === "paid") {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
        Paid
      </span>
    );
  }
  if (s === "issued") {
    return (
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30"
        title="Invoice issued; pending balance due"
      >
        Issued (Due)
      </span>
    );
  }
  if (s === "cancelled") {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
        Cancelled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/30">
      {status || "Draft"}
    </span>
  );
}

export default function InvoiceList() {
  const dark = useDarkMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState(() => searchParams.get("search") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => (searchParams.get("search") || "").trim());
  const [page, setPage] = useState(() => {
    const p = Number.parseInt(searchParams.get("page") || "1", 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  });
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [meta, setMeta] = useState({ current: 1, last: 1, from: 0, to: 0 });
  const [viewingId, setViewingId] = useState(null);
  const [printOnOpen, setPrintOnOpen] = useState(false);
  const [filter, setFilter] = useState(() => ({
    date: searchParams.get("date") || null,
    month: searchParams.get("month") || null,
    year: searchParams.get("year") || null,
  }));

  const openView = (id, print = false) => {
    setPrintOnOpen(print);
    setViewingId(id);
  };

  const closeView = () => {
    setViewingId(null);
    setPrintOnOpen(false);
  };

  const [pdfLoadingId, setPdfLoadingId] = useState(null);

  const handleDownloadPdf = async (invoice) => {
    if (!invoice?.id) return;
    setPdfLoadingId(invoice.id);
    try {
      const blob = await downloadFile(`admin/invoices/${invoice.id}/pdf`);
      const url = window.URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${invoice.invoice_number || "invoice"}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      message.success("Invoice PDF downloaded");
    } catch (err) {
      console.warn("Server PDF not available, opening print preview fallback:", err);
      message.warning(err?.message ?? "Official PDF unavailable — opening preview.");
      openView(invoice.id, false);
    } finally {
      setPdfLoadingId(null);
    }
  };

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

  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedSearch) next.set("search", debouncedSearch);
    if (page > 1) next.set("page", String(page));
    if (filter.date) next.set("date", filter.date);
    if (filter.month) next.set("month", String(filter.month));
    if (filter.year) next.set("year", String(filter.year));
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, page, filter, setSearchParams]);

  const handleFilterChange = (next) => {
    setFilter(next);
    setPage(1);
  };

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("per_page", String(PER_PAGE));
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (filter.date) params.set("date", filter.date);
    if (filter.month) params.set("month", String(filter.month));
    if (filter.year) params.set("year", String(filter.year));
    const path = `admin/invoices?${params.toString()}`;
    request(withBranchScope(path, selectedBranchId), "get").then((res) => {
      if (res?.errors) {
        message.error(res.errors.message ?? "Unable to load invoices.");
        setRows([]);
        setTotalInvoices(0);
      } else {
        const list = Array.isArray(res?.data) ? res.data : [];
        setRows(list);
        const m = res?.meta;
        setTotalInvoices(m?.total ?? res?.total ?? list.length);
        setMeta({
          current: m?.current_page ?? page,
          last: m?.last_page ?? 1,
          from: m?.from ?? (list.length ? 1 : 0),
          to: m?.to ?? list.length,
        });
      }
      setLoading(false);
    });
  }, [page, debouncedSearch, selectedBranchId, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";

  return (
    <div
      className={`min-h-full rounded-xl p-4 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <h2 className={`text-[26px] font-bold mb-5 ${titleCls}`}>Invoices</h2>
      <DateFilter filter={filter ?? EMPTY_DATE_FILTER} onChange={handleFilterChange} dark={dark} />
      <div className={`rounded-xl border overflow-hidden ${card}`}>
        <div
          className={`px-4 sm:px-6 py-4 border-b flex flex-col sm:flex-row sm:justify-between gap-3 ${cardHdr}`}
        >
          <span className={`font-semibold ${titleCls}`}>{totalInvoices} invoices</span>
          <div className="relative w-full sm:w-auto">
            <MdSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search invoice, booking, guest…"
              className={`w-full sm:w-56 pl-9 pr-3 py-1.5 text-sm rounded-lg border ${
                dark ? "bg-gray-700 border-gray-600 text-gray-100" : "border-[#D9E2EC]"
              }`}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className={dark ? "bg-gray-700/60 text-gray-400" : "bg-[#F5F8FC] text-[#829AB1]"}>
              <tr>
                {["No.", "Invoice", "Booking", "Guest", "Total", "Status", "Issued", "Action"].map((h) => (
                  <th
                    key={h}
                    className={`px-4 py-3 text-left text-xs uppercase whitespace-nowrap ${h === "No." ? "w-12" : ""} ${h === "Action" ? "text-center" : ""}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className={`py-12 text-center text-sm ${subText}`}>Loading…</td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className={`py-12 text-center text-sm ${subText}`}>No invoices found</td>
                </tr>
              ) : (
                rows.map((inv, idx) => (
                  <tr key={inv.id} className={dark ? "border-t border-gray-700" : "border-t border-[#D9E2EC]"}>
                    <td className={`px-4 py-3 text-sm ${subText}`}>{(meta.from || (page - 1) * PER_PAGE + 1) + idx}</td>
                    <td className={`px-4 py-3 text-sm whitespace-nowrap font-medium ${titleCls}`}>{inv.invoice_number}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">
                      <Link
                        to={`/booking/bookings?search=${encodeURIComponent(inv.booking?.booking_code || "")}`}
                        className="font-medium text-amber-600 dark:text-amber-400 hover:underline"
                        title="View booking details"
                      >
                        {inv.booking?.booking_code || "—"}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm">{inv.booking?.user?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">{fmtAmt(inv.total)}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">{renderStatusBadge(inv.status)}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">
                      {inv.issued_at ? fmtDateTime(inv.issued_at) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <Button onClick={() => openView(inv.id, false)} className="text-xs inline-flex items-center gap-1">
                          <MdVisibility size={14} /> View
                        </Button>
                        <Button
                          onClick={() => openView(inv.id, true)}
                          className="text-xs inline-flex items-center gap-1 bg-[#FF6B00] text-white hover:!bg-[#e05e00]"
                        >
                          <MdPrint size={14} /> Print
                        </Button>
                        <Button
                          size="small"
                          loading={pdfLoadingId === inv.id}
                          onClick={() => handleDownloadPdf(inv)}
                          className={`text-xs inline-flex items-center gap-1 ${
                            dark
                              ? "border-gray-600 text-gray-200"
                              : "border-[#D9E2EC] text-[#102A43]"
                          }`}
                          title="Download official server PDF"
                        >
                          PDF
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {!loading && totalInvoices > 0 && (
          <div className={`px-6 py-3 border-t flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm ${cardHdr} ${subText}`}>
            <span>
              Page {meta.current} of {meta.last}
              {" · "}
              {totalInvoices} record{totalInvoices !== 1 ? "s" : ""}
            </span>
            <Pagination
              current={page}
              pageSize={PER_PAGE}
              total={totalInvoices}
              showSizeChanger={false}
              onChange={(p) => setPage(p)}
            />
          </div>
        )}
      </div>

      <InvoiceViewModal
        invoiceId={viewingId}
        open={!!viewingId}
        onClose={closeView}
        dark={dark}
        autoPrint={printOnOpen}
      />
    </div>
  );
}