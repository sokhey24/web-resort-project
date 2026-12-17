import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, DatePicker, Empty, Modal, Select, Tag } from "antd";
import dayjs from "dayjs";
import { MdSearch, MdVisibility } from "react-icons/md";
import { request } from "../../util/request";
import { useBranchStore } from "../../store/useBranchStore";
import { extractRowData } from "../../util/asList";
import { getVisiblePages } from "../../util/visiblePages";

const { RangePicker } = DatePicker;
const PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 300;

function formatActionType(action) {
  if (!action) return "—";
  const known = {
    login: "Signed in",
    profile_updated: "Profile updated",
    password_changed: "Password changed",
    avatar_uploaded: "Photo updated",
    avatar_deleted: "Photo removed",
    preferences_updated: "Preferences updated",
    session_revoked: "Session revoked",
    all_sessions_revoked: "All sessions revoked",
    two_factor_enabled: "2FA enabled",
    two_factor_disabled: "2FA disabled",
  };
  if (known[action]) return known[action];
  return action
    .replace(/[._]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function buildQueryString({ page, action, userId, branchId, dateRange, search }) {
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("per_page", String(PER_PAGE));
  params.set("days", "90");
  params.set("audience", "guest");
  if (action) params.set("action", action);
  if (userId) params.set("user_id", String(userId));
  if (branchId) params.set("branch_id", String(branchId));
  if (dateRange?.[0]) params.set("from", dateRange[0].format("YYYY-MM-DD"));
  if (dateRange?.[1]) params.set("to", dateRange[1].format("YYYY-MM-DD"));
  if (search) params.set("search", search);
  return params.toString();
}

export default function GuestActivityLogTab({ dark }) {
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);
  const scopedBranchName = useBranchStore((s) => s.scopedBranchName);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, last: 1 });
  const [actionTypes, setActionTypes] = useState([]);
  const [action, setAction] = useState(null);
  const [userId, setUserId] = useState(null);
  const [guestOptions, setGuestOptions] = useState([]);
  const [branchId, setBranchId] = useState(
    selectedBranchId != null && selectedBranchId !== "" ? selectedBranchId : null
  );
  const [dateRange, setDateRange] = useState([dayjs().subtract(90, "day"), dayjs()]);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [detailsRow, setDetailsRow] = useState(null);

  useEffect(() => {
    request("admin/guests", "get")
      .then((res) => {
        const list = extractRowData(res);
        setGuestOptions(
          list.map((g) => ({
            value: g.id,
            label: `${g.name ?? "Guest"} (${g.email ?? g.id})`,
          }))
        );
      })
      .catch(() => setGuestOptions([]));
  }, []);

  useEffect(() => {
    if (branchScopeLocked && selectedBranchId != null) {
      setBranchId(selectedBranchId);
    }
  }, [branchScopeLocked, selectedBranchId]);

  useEffect(() => {
    const t = setTimeout(() => {
      const next = searchQuery.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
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
      search: debouncedSearch,
    }),
    [page, action, userId, effectiveBranchId, dateRange, debouncedSearch]
  );

  const load = useCallback(() => {
    setLoading(true);
    const qs = buildQueryString(filters);
    request(`admin/activity-logs?${qs}`, "get")
      .then((res) => {
        if (res?.errors) {
          setLoadError(res.errors.message ?? "Unable to load guest activity.");
          setRows([]);
          setMeta({ total: 0, last: 1 });
        } else {
          setLoadError("");
          setRows(Array.isArray(res?.data) ? res.data : []);
          const m = res?.meta ?? {};
          setMeta({ total: m.total ?? 0, last: m.last_page ?? 1 });
          if (Array.isArray(res?.filters?.actions)) {
            setActionTypes(
              res.filters.actions.map((a) => ({ value: a, label: formatActionType(a) }))
            );
          }
        }
        setLoading(false);
      })
      .catch(() => {
        setLoadError("Unable to load guest activity.");
        setRows([]);
        setLoading(false);
      });
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const thText = dark ? "text-gray-400" : "text-[#829AB1]";
  const thead = dark ? "bg-gray-700/60" : "bg-[#F5F8FC]";
  const tbody = dark ? "bg-gray-800 divide-gray-700" : "bg-white divide-[#D9E2EC]";
  const rowHover = dark ? "hover:bg-gray-700/50" : "hover:bg-[#F5F8FC]";
  const divider = dark ? "divide-gray-700" : "divide-[#D9E2EC]";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48 placeholder:text-[#829AB1]";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold text-[#486581] hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  const totalPages = Math.max(1, meta.last ?? 1);
  const visiblePages = useMemo(
    () => getVisiblePages(page, totalPages),
    [page, totalPages],
  );
  const pageStart = meta.total === 0 ? 0 : (page - 1) * PER_PAGE + 1;
  const pageEnd = Math.min(page * PER_PAGE, meta.total);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
  <>
    <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
      <div className={`px-6 py-4 border-b flex flex-col gap-3 ${cardHdr}`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <span className={`text-[18px] font-semibold ${titleCls}`}>User active log</span>
            <p className={`text-xs mt-0.5 ${subText}`}>
              Website guest sign-ins and account actions (customer role). Not shown in staff Audit Logs.
            </p>
          </div>
          <span
            className={`self-start px-2 py-0.5 rounded-full text-xs font-semibold ring-1 ${
              dark
                ? "bg-blue-900/40 text-blue-400 ring-blue-700"
                : "bg-[#FF6B00]/10 text-[#102A43] ring-[#FF6B00]/20"
            }`}
          >
            {meta.total} events
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            allowClear
            placeholder="All guests"
            className="min-w-[200px]"
            value={userId}
            onChange={(v) => {
              setUserId(v ?? null);
              setPage(1);
            }}
            options={guestOptions}
            showSearch
            optionFilterProp="label"
          />
          <Select
            allowClear
            placeholder="All actions"
            className="min-w-[160px]"
            value={action}
            onChange={(v) => {
              setAction(v ?? null);
              setPage(1);
            }}
            options={actionTypes}
          />
          <RangePicker
            value={dateRange}
            onChange={(range) => {
              setDateRange(range ?? [dayjs().subtract(90, "day"), dayjs()]);
              setPage(1);
            }}
            className="max-w-[260px]"
          />
          {branchScopeLocked && scopedBranchName ? (
            <span className={`text-xs font-medium px-2.5 py-1 rounded-lg ring-1 ${dark ? "text-gray-300 ring-gray-600 bg-gray-700/80" : "text-[#486581] ring-[#D9E2EC] bg-white"}`}>
              Branch: {scopedBranchName}
            </span>
          ) : null}
          <div className="relative">
            <MdSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-lg text-gray-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search activity…"
              className={searchCls}
            />
          </div>
        </div>
      </div>

      {loadError ? (
        <p className={`px-6 py-8 text-sm text-red-500`}>{loadError}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={`min-w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider w-12 ${thText}`}>No.</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>When</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Guest</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Action</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Details</th>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>IP</th>
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {loading ? (
                <tr>
                  <td colSpan={6} className={`py-16 text-center text-sm ${subText}`}>
                    Loading…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12">
                    <Empty description="No guest activity in this period" />
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={row.id} className={rowHover}>
                    <td className={`px-4 py-3 text-sm ${subText}`}>{pageStart + idx}</td>
                    <td className={`px-4 py-3 text-sm whitespace-nowrap ${subText}`}>
                      {row.created_at ? dayjs(row.created_at).format("DD MMM YYYY, HH:mm") : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <p className={`text-sm font-medium ${titleCls}`}>{row.staff_name ?? "—"}</p>
                      <p className={`text-xs ${subText}`}>{row.staff_email ?? ""}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Tag color="orange">{formatActionType(row.action)}</Tag>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className={`text-xs truncate ${subText}`}>{row.description ?? "—"}</p>
                      {row.changes && (
                        <Button
                          type="link"
                          size="small"
                          icon={<MdVisibility size={14} />}
                          onClick={() => setDetailsRow(row)}
                          className="!px-0 !text-xs"
                        >
                          View
                        </Button>
                      )}
                    </td>
                    <td className={`px-4 py-3 text-xs ${subText}`}>{row.ip_address ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className={`px-6 py-3 border-t flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-sm ${cardHdr} ${subText}`}>
        <span>
          Showing {pageStart}–{pageEnd} of {meta.total} · Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-1 flex-wrap">
          <Button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className={pageBtn}
          >
            Previous
          </Button>
          {visiblePages.map((p) => (
            <Button
              key={p}
              onClick={() => setPage(p)}
              className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                page === p
                  ? "bg-[#FF6B00] text-white"
                  : dark
                    ? "hover:bg-gray-700 text-gray-400"
                    : "hover:bg-[#F5F8FC] text-[#486581]"
              }`}
            >
              {p}
            </Button>
          ))}
          <Button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className={pageBtn}
          >
            Next
          </Button>
        </div>
      </div>
    </div>

    <Modal
      open={Boolean(detailsRow)}
      title="Activity details"
      footer={null}
      onCancel={() => setDetailsRow(null)}
      centered
    >
      {detailsRow && (
        <pre className="text-xs p-3 rounded-lg bg-gray-50 dark:bg-gray-900 overflow-auto max-h-[50vh]">
          {typeof detailsRow.changes === "string"
            ? detailsRow.changes
            : JSON.stringify(detailsRow.changes, null, 2)}
        </pre>
      )}
    </Modal>
  </>
  );
}