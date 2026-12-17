import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, DatePicker, Empty, Modal, Select, Tag, message } from "antd";
import dayjs from "dayjs";
import { MdDownload, MdSearch, MdVisibility } from "react-icons/md";
import { useDarkMode } from "../../util/DarkModeContext";
import { request } from "../../util/request";
import config from "../../util/config";
import { getToken } from "../../util/auth";
import useCatalogData from "../../hooks/useCatalogData";
import { useBranchStore } from "../../store/useBranchStore";

const { RangePicker } = DatePicker;
const PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 300;

function formatActionType(action) {
  if (!action) return "—";
  const known = {
    login: "Login",
    "booking.rescheduled": "Booking Rescheduled",
    "payment.reconciled": "Payment Reconciled",
    "permission.updated": "Staff Role Updated",
    "permission.granted": "Permission Granted",
    "permission.revoked": "Permission Revoked",
    legal_document_updated: "Legal Document Updated",
    created: "Created",
    updated: "Updated",
    deleted: "Deleted",
  };
  if (known[action]) return known[action];
  return action
    .replace(/[._]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function actionTagColor(action) {
  if (!action) return "default";
  const a = String(action).toLowerCase();
  if (a === "login") return "success";
  if (a.includes("delete") || a.includes("revoked")) return "error";
  if (a.includes("permission") || a.includes("role")) return "purple";
  if (a.includes("payment") || a.includes("refund")) return "gold";
  if (a.includes("legal") || a.includes("document")) return "cyan";
  return "processing";
}

function normalizeChanges(changes) {
  if (changes == null) return null;
  if (typeof changes === "string") {
    try {
      return JSON.parse(changes);
    } catch {
      return null;
    }
  }
  return changes;
}

function hasNonemptyChanges(changes) {
  const value = normalizeChanges(changes);
  if (value == null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return Boolean(value);
}

function formatChangesJson(changes) {
  const value = normalizeChanges(changes);
  if (value == null) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function ChangesDiffBody({ changes, dark }) {
  const value = normalizeChanges(changes);
  if (!value || typeof value !== "object") {
    return (
      <pre
        className={`text-xs p-3 rounded-lg overflow-auto max-h-[60vh] font-mono ${
          dark ? "bg-gray-900 text-gray-100 border border-gray-700" : "bg-gray-50 text-gray-800 border border-gray-200"
        }`}
      >
        {formatChangesJson(changes)}
      </pre>
    );
  }

  const before = value.before ?? value.from ?? value.old;
  const after = value.after ?? value.to ?? value.new;
  const preCls = `text-xs p-3 rounded-lg overflow-auto max-h-[50vh] font-mono ${
    dark ? "bg-gray-900 text-emerald-100 border border-gray-700" : "bg-gray-50 text-gray-800 border border-gray-200"
  }`;

  if (before !== undefined || after !== undefined) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <div className={`text-xs font-semibold mb-1.5 ${dark ? "text-amber-300" : "text-amber-700"}`}>Before</div>
          <pre className={preCls}>{before != null ? JSON.stringify(before, null, 2) : "—"}</pre>
        </div>
        <div>
          <div className={`text-xs font-semibold mb-1.5 ${dark ? "text-sky-300" : "text-sky-700"}`}>After</div>
          <pre className={preCls}>{after != null ? JSON.stringify(after, null, 2) : "—"}</pre>
        </div>
      </div>
    );
  }

  return (
    <pre className={`${preCls} max-h-[60vh]`}>{formatChangesJson(value)}</pre>
  );
}

function isDefaultAuditDateRange(range) {
  if (!range?.[0] || !range?.[1]) return true;
  return (
    range[0].isSame(dayjs().subtract(90, "day"), "day") &&
    range[1].isSame(dayjs(), "day")
  );
}

function buildQueryString({ page, action, userId, branchId, dateRange, search }) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("per_page", String(PER_PAGE));
  params.set("days", "90");
  params.set("audience", "staff");
  if (action) params.set("action", action);
  if (userId) params.set("user_id", String(userId));
  if (branchId) params.set("branch_id", String(branchId));
  if (dateRange?.[0]) params.set("from", dateRange[0].format("YYYY-MM-DD"));
  if (dateRange?.[1]) params.set("to", dateRange[1].format("YYYY-MM-DD"));
  if (search) params.set("search", search);
  return params.toString();
}

export default function AuditLogPage() {
  const dark = useDarkMode();
  const { branches } = useCatalogData({ autoFetch: true });
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);
  const scopedBranchName = useBranchStore((s) => s.scopedBranchName);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, last: 1, current: 1 });
  const [actionTypes, setActionTypes] = useState([]);
  const [action, setAction] = useState(null);
  const [userId, setUserId] = useState(null);
  const [branchId, setBranchId] = useState(selectedBranchId ?? null);
  const [dateRange, setDateRange] = useState([dayjs().subtract(90, "day"), dayjs()]);
  const [staffOptions, setStaffOptions] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [changesModal, setChangesModal] = useState(null);

  useEffect(() => {
    request("admin/users/lookup", "get").then((res) => {
      const list = Array.isArray(res?.data) ? res.data : [];
      setStaffOptions(
        list.map((u) => ({
          value: u.id,
          label: `${u.name ?? "User"} (${u.email ?? u.id})`,
        }))
      );
    });
  }, []);

  useEffect(() => {
    if (branchScopeLocked && selectedBranchId != null) {
      setBranchId(selectedBranchId);
    }
  }, [branchScopeLocked, selectedBranchId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchQuery.trim();
      setDebouncedSearchQuery((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const effectiveBranchId =
    branchScopeLocked && selectedBranchId != null ? selectedBranchId : branchId;

  const filters = useMemo(
    () => ({
      page,
      action,
      userId,
      branchId: effectiveBranchId,
      dateRange,
      search: debouncedSearchQuery,
    }),
    [page, action, userId, effectiveBranchId, dateRange, debouncedSearchQuery]
  );

  const defaultBranchId = selectedBranchId ?? null;

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        debouncedSearchQuery ||
          action ||
          userId ||
          effectiveBranchId !== defaultBranchId ||
          !isDefaultAuditDateRange(dateRange)
      ),
    [debouncedSearchQuery, action, userId, effectiveBranchId, defaultBranchId, dateRange]
  );

  const resetFilters = useCallback(() => {
    setSearchQuery("");
    setDebouncedSearchQuery("");
    setAction(null);
    setUserId(null);
    setBranchId(defaultBranchId);
    setDateRange([dayjs().subtract(90, "day"), dayjs()]);
    setPage(1);
  }, [defaultBranchId]);

  const load = useCallback(() => {
    setLoading(true);
    const qs = buildQueryString(filters);
    request(`admin/activity-logs?${qs}`, "get").then((res) => {
      if (res?.errors) {
        setLoadError(res.errors.message ?? "Unable to load audit logs.");
        setRows([]);
        setMeta({ total: 0, last: 1, current: 1 });
      } else {
        setLoadError("");
        setRows(Array.isArray(res?.data) ? res.data : []);
        const m = res?.meta ?? {};
        setMeta({
          total: m.total ?? 0,
          last: m.last_page ?? 1,
          current: m.current_page ?? 1,
        });
        if (Array.isArray(res?.filters?.actions)) {
          setActionTypes(res.filters.actions.map((a) => ({ value: a, label: formatActionType(a) })));
        }
      }
      setLoading(false);
    });
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const qs = buildQueryString({ ...filters, page: 1 });
      const token = getToken();
      const res = await fetch(`${config.base_url}admin/activity-logs/export?${qs}`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          Accept: "text/csv",
        },
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `staff-audit-log-${dayjs().format("YYYY-MM-DD")}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      message.success("Audit log exported.");
    } catch {
      message.error("Could not export audit log.");
    } finally {
      setExporting(false);
    }
  };

  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const thText = dark ? "text-gray-400" : "text-[#829AB1]";
  const thead = dark ? "bg-gray-700/60" : "bg-[#F5F8FC]";
  const tbody = dark ? "bg-gray-800 divide-gray-700" : "bg-white divide-[#D9E2EC]";
  const rowHover = dark ? "hover:bg-gray-700/50" : "hover:bg-[#F5F8FC]";
  const divider = dark ? "divide-gray-700" : "divide-[#D9E2EC]";
  const searchCls = dark
    ? "pl-9 pr-3 py-2 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-full sm:w-56"
    : "pl-9 pr-3 py-2 text-sm border border-[#D9E2EC] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-full sm:w-56 placeholder:text-[#829AB1]";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold text-[#486581] hover:bg-[#F5F8FC] disabled:opacity-40";
  const badgePrimary = dark
    ? "bg-blue-900/40 text-blue-400 ring-blue-700"
    : "bg-[#FFF3E8] text-[#FF6B00] ring-[#FFD4A8]";
  const badgeMuted = dark
    ? "bg-gray-700 text-gray-300 ring-gray-600"
    : "bg-white text-[#486581] ring-[#D9E2EC]";

  const total = meta.total;
  const pageStart = total === 0 ? 0 : (page - 1) * PER_PAGE + 1;
  const pageEnd = Math.min(page * PER_PAGE, total);
  const lastPage = meta.last;

  return (
    <div
      className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h2 className={`text-[26px] font-bold ${titleCls}`}>Staff Audit Log</h2>
          <p className={`text-sm mt-1 max-w-2xl ${subText}`}>
            Staff and panel user actions in the last 90 days. Website guest activity is under{" "}
            <span className="font-medium">User Guests → Guest activity log</span>.
          </p>
        </div>
        <Button
          type="primary"
          loading={exporting}
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 !bg-[#FF6B00] hover:!bg-[#e05e00] shrink-0"
          icon={<MdDownload />}
        >
          Export CSV
        </Button>
      </div>

      <div className={`rounded-xl border shadow-sm overflow-hidden ${card}`}>
        <div className={`px-6 py-4 border-b flex flex-col gap-3 ${cardHdr}`}>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[18px] font-semibold ${titleCls}`}>Activity records</span>
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ring-1 ${badgePrimary}`}>
                {total} records
              </span>
              {hasActiveFilters && (
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ring-1 ${badgeMuted}`}>
                  Filtered
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <MdSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-lg text-gray-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search description, action, IP…"
                  className={searchCls}
                  aria-label="Search audit log"
                />
              </div>
              {hasActiveFilters && (
                <Button size="small" type="link" onClick={resetFilters} className="!text-xs">
                  Clear filters
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <RangePicker
              value={dateRange}
              onChange={(v) => {
                setDateRange(v ?? [dayjs().subtract(90, "day"), dayjs()]);
                setPage(1);
              }}
              disabledDate={(d) => d && (d.isAfter(dayjs()) || d.isBefore(dayjs().subtract(90, "day")))}
              className="max-w-[260px]"
            />
            <Select
              allowClear
              placeholder="All actions"
              className="min-w-[160px]"
              options={actionTypes}
              value={action}
              showSearch
              optionFilterProp="label"
              onChange={(v) => {
                setAction(v ?? null);
                setPage(1);
              }}
            />
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="All staff"
              className="min-w-[200px]"
              options={staffOptions}
              value={userId}
              onChange={(v) => {
                setUserId(v ?? null);
                setPage(1);
              }}
            />
            {branchScopeLocked && scopedBranchName ? (
              <span className={`text-xs font-medium px-2.5 py-1.5 rounded-lg ring-1 ${badgeMuted}`}>
                Branch: {scopedBranchName}
              </span>
            ) : (
              <Select
                allowClear
                placeholder="All branches"
                className="min-w-[160px]"
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
                value={branchId}
                onChange={(v) => {
                  setBranchId(v ?? null);
                  setPage(1);
                }}
              />
            )}
          </div>
        </div>

        {loadError ? (
          <div className="p-6">
            <Alert
              type="error"
              showIcon
              message="Could not load audit log"
              description={loadError}
              action={
                <Button type="primary" onClick={load} className="bg-[#FF6B00] hover:bg-[#e05e00]">
                  Retry
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`min-w-full divide-y ${divider}`}>
              <thead className={thead}>
                <tr>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider w-12 ${thText}`}>
                    No.
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>
                    Timestamp
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>
                    Staff
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider hidden md:table-cell ${thText}`}>
                    Role
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider hidden lg:table-cell ${thText}`}>
                    Branch
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>
                    Action
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider hidden sm:table-cell ${thText}`}>
                    IP
                  </th>
                  <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider min-w-[200px] ${thText}`}>
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className={`${tbody} divide-y`}>
                {loading ? (
                  <tr>
                    <td colSpan={8} className={`py-16 text-center text-sm ${subText}`}>
                      Loading…
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12">
                      <Empty
                        description={
                          hasActiveFilters
                            ? "No activity logs match your filters."
                            : "No staff activity in the last 90 days."
                        }
                      >
                        {hasActiveFilters && <Button onClick={resetFilters}>Reset filters</Button>}
                      </Empty>
                    </td>
                  </tr>
                ) : (
                  rows.map((r, idx) => (
                    <tr key={r.id} className={rowHover}>
                      <td className={`px-4 py-3 text-sm ${subText}`}>{pageStart + idx}</td>
                      <td className={`px-4 py-3 text-sm whitespace-nowrap ${subText}`}>
                        {r.created_at ? dayjs(r.created_at).format("DD MMM YYYY, HH:mm") : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <p className={`text-sm font-medium ${titleCls}`}>{r.staff_name ?? "System"}</p>
                        <p className={`text-xs ${subText}`}>{r.staff_email ?? ""}</p>
                      </td>
                      <td className={`px-4 py-3 text-sm hidden md:table-cell ${subText}`}>{r.role ?? "—"}</td>
                      <td className={`px-4 py-3 text-sm hidden lg:table-cell ${subText}`}>{r.branch ?? "—"}</td>
                      <td className="px-4 py-3">
                        <Tag color={actionTagColor(r.action)}>{formatActionType(r.action)}</Tag>
                      </td>
                      <td className={`px-4 py-3 text-xs hidden sm:table-cell ${subText}`}>{r.ip_address ?? "—"}</td>
                      <td className="px-4 py-3 max-w-xs">
                        <p className={`text-xs line-clamp-2 ${subText}`}>{r.description ?? "—"}</p>
                        {hasNonemptyChanges(r.changes) && (
                          <Button
                            type="link"
                            size="small"
                            icon={<MdVisibility size={14} />}
                            onClick={() => setChangesModal(r)}
                            className="!px-0 !h-auto !text-xs mt-0.5"
                          >
                            View changes
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        <div
          className={`px-6 py-3 border-t flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-sm ${cardHdr} ${subText}`}
        >
          <span>
            Showing {pageStart}–{pageEnd} of {total} · 90-day window · Page {page} of {lastPage}
          </span>
          <div className="flex items-center gap-1 flex-wrap">
            <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1 || loading} className={pageBtn}>
              Previous
            </Button>
            {Array.from({ length: Math.min(lastPage, 7) }, (_, i) => {
              let p = i + 1;
              if (lastPage > 7) {
                if (page <= 4) p = i + 1;
                else if (page >= lastPage - 3) p = lastPage - 6 + i;
                else p = page - 3 + i;
              }
              return (
                <Button
                  key={p}
                  onClick={() => setPage(p)}
                  disabled={loading}
                  className={`w-8 h-8 rounded-[8px] text-xs font-semibold ${
                    page === p ? "bg-[#FF6B00] text-white" : dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#486581]"
                  }`}
                >
                  {p}
                </Button>
              );
            })}
            <Button
              onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
              disabled={page >= lastPage || loading}
              className={pageBtn}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <Modal
        title={
          changesModal
            ? `Change details — ${formatActionType(changesModal.action)}`
            : "Change details"
        }
        open={Boolean(changesModal)}
        onCancel={() => setChangesModal(null)}
        footer={
          <Button type="primary" onClick={() => setChangesModal(null)} className="bg-[#FF6B00] hover:bg-[#e05e00]">
            Close
          </Button>
        }
        width={720}
        centered
        destroyOnClose
      >
        {changesModal && (
          <div className="space-y-4">
            <div className={`rounded-lg px-3 py-2 text-sm ${dark ? "bg-gray-700/50 text-gray-200" : "bg-[#F5F8FC] text-[#486581]"}`}>
              {changesModal.description ?? "—"}
            </div>
            <div>
              <p className={`text-xs font-semibold uppercase tracking-wide mb-2 ${subText}`}>Payload</p>
              <ChangesDiffBody changes={changesModal.changes} dark={dark} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}