import { useEffect, useMemo, useState } from "react";
import { Pagination } from "antd";
import { SearchBar } from "../../FilterData/Filter_data";

export const TABLE_PAGE_SIZE = 10;

export function Card({ title, children, dark, className = "" }) {
  return (
    <div
      className={`rounded-xl border overflow-hidden ${
        dark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200/80 shadow-sm"
      } ${className}`}
    >
      {title && (
        <div
          className={`px-5 py-3 border-b text-sm font-semibold ${
            dark ? "border-slate-800 text-slate-100" : "border-slate-100 text-slate-900"
          }`}
        >
          {title}
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}

export function SimpleTable({ columns, data, dark, pageSize = TABLE_PAGE_SIZE, searchKeys = [] }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    if (!search.trim() || searchKeys.length === 0) return data;
    const q = search.toLowerCase();
    return data.filter((row) =>
      searchKeys.some((k) => String(row[k] ?? "").toLowerCase().includes(q)),
    );
  }, [data, search, searchKeys]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    setPage(1);
  }, [search, data.length]);

  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const th = `px-4 py-2 text-left text-xs font-semibold uppercase tracking-wider ${dark ? "text-[#829AB1] bg-gray-700/60" : "text-[#486581] bg-[#F5F8FC]"}`;
  const td = `px-4 py-3 text-sm whitespace-nowrap ${dark ? "text-gray-300" : "text-[#486581]"}`;
  const tr = `border-b ${dark ? "border-gray-700 hover:bg-gray-700/40" : "border-[#D9E2EC] hover:bg-[#F5F8FC]"} transition-colors`;

  return (
    <div>
      {searchKeys.length > 0 && (
        <div className="px-1 pb-3">
          <SearchBar value={search} onChange={setSearch} dark={dark} placeholder="Search…" />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={th}>
                  {c.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className={`text-center py-8 text-sm ${dark ? "text-[#829AB1]" : "text-gray-400"}`}>
                  No data
                </td>
              </tr>
            ) : (
              paged.map((row, i) => (
                <tr key={row.key ?? row.id ?? i} className={tr}>
                  {columns.map((c) => (
                    <td key={c.key} className={td}>
                      {c.render ? c.render(row[c.key], row) : row[c.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > pageSize && (
        <div className={`flex items-center justify-between pt-3 mt-1 border-t ${dark ? "border-gray-700" : "border-gray-100"}`}>
          <span className={`text-xs ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
            {filtered.length} record{filtered.length !== 1 ? "s" : ""}
          </span>
          <Pagination
            current={page}
            pageSize={pageSize}
            total={filtered.length}
            onChange={setPage}
            size="small"
            showSizeChanger={false}
          />
        </div>
      )}
    </div>
  );
}

export function StatusBadge({ value, dark }) {
  const map = {
    confirmed: { light: "bg-green-100 text-green-700", dark: "bg-green-900/40 text-green-400" },
    pending: { light: "bg-yellow-100 text-yellow-700", dark: "bg-yellow-900/40 text-yellow-400" },
    cancelled: { light: "bg-red-100 text-red-700", dark: "bg-red-900/40 text-red-400" },
    completed: { light: "bg-blue-100 text-blue-700", dark: "bg-blue-900/40 text-blue-400" },
    checked_in: { light: "bg-teal-100 text-teal-700", dark: "bg-teal-900/40 text-teal-400" },
    checked_out: { light: "bg-purple-100 text-purple-700", dark: "bg-purple-900/40 text-purple-400" },
    paid: { light: "bg-green-100 text-green-700", dark: "bg-green-900/40 text-green-400" },
    failed: { light: "bg-red-100 text-red-700", dark: "bg-red-900/40 text-red-400" },
    refunded: { light: "bg-orange-100 text-orange-700", dark: "bg-orange-900/40 text-orange-400" },
  };
  const s = map[value?.toLowerCase()] ?? map.pending;
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${dark ? s.dark : s.light}`}>
      {value?.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())}
    </span>
  );
}
