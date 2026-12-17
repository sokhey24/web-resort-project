import { useCallback, useEffect, useState } from "react";
import { Button, Empty, Spin } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import { request } from "../../util/request";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import {
  roomCardClass,
  roomPageShellClass,
  roomPageSubTextClass,
  roomPageTitleClass,
} from "./roomHelpers";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from "recharts";

function normalizeTrend(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => ({
      date: row?.date ?? "",
      label: row?.label ?? row?.date ?? "",
      rate: Number(row?.rate ?? 0),
      occupied: Number(row?.occupied ?? row?.active_stays ?? 0),
      sellable: Number(row?.sellable ?? 0),
    }))
    .filter((row) => row.date || row.label);
}

export default function OccupancyRate() {
  const dark = useDarkMode();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    const path = withBranchScope("resort/dashboard", selectedBranchId);
    request(path, "get")
      .then((res) => {
        if (res?.errors) {
          setSummary(null);
          setError(res.errors.message ?? "Unable to load occupancy data.");
          return;
        }
        if (res) {
          setSummary(res);
        } else {
          setSummary(null);
          setError("Unable to load occupancy data.");
        }
      })
      .catch(() => {
        setSummary(null);
        setError("Unable to load occupancy data.");
      })
      .finally(() => setLoading(false));
  }, [selectedBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  const chartData = normalizeTrend(summary?.occupancy_trend);
  const occupied = Number(summary?.rooms_occupied ?? 0);
  const available = Number(summary?.rooms_available ?? 0);
  const maintenance = Number(summary?.rooms_maintenance ?? 0);
  const rate = Number(summary?.occupancy_rate ?? 0);

  const card = roomCardClass(dark);
  const titleCls = roomPageTitleClass(dark);
  const subText = roomPageSubTextClass(dark);
  const axisClr = dark ? "#6b7280" : "#9ca3af";
  const gridClr = dark ? "#374151" : "#e5e7eb";

  const stats = [
    { label: "Current Rate", value: `${rate}%`, color: "#52c41a" },
    { label: "Occupied / Available", value: `${occupied} / ${available}`, color: "#1677ff" },
    { label: "Maintenance", value: String(maintenance), color: "#faad14" },
  ];

  const period = summary?.occupancy_trend_period;
  const periodHint = period?.date_from && period?.date_to
    ? `${period.date_from} — ${period.date_to}`
    : null;

  return (
    <div
      className={`w-full min-w-0 max-w-full ${roomPageShellClass(dark)}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <h2 className={`text-2xl sm:text-[26px] font-bold mb-5 break-words ${titleCls}`}>Occupancy Rate</h2>

      {error && !loading && (
        <div className={`rounded-xl border p-4 mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${card}`}>
          <p className={`text-sm m-0 ${subText}`}>{error}</p>
          <Button type="primary" onClick={load} className="self-start sm:self-auto">Retry</Button>
        </div>
      )}

      <Spin spinning={loading}>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-3 sm:gap-4 mb-6">
          {stats.map((s) => (
            <div key={s.label} className={`min-w-0 rounded-xl border p-4 shadow-sm ${card}`}>
              <p className={`text-[13px] font-semibold uppercase tracking-wide mb-1 break-words ${subText}`}>{s.label}</p>
              {loading ? (
                <div className={`h-9 w-24 max-w-full rounded animate-pulse ${dark ? "bg-gray-700" : "bg-[#EEF2F6]"}`} />
              ) : (
                <p className="text-2xl sm:text-[28px] font-bold tabular-nums break-words" style={{ color: s.color }}>{s.value}</p>
              )}
            </div>
          ))}
        </div>
        <div className={`min-w-0 rounded-xl border shadow-sm p-4 sm:p-5 ${card}`}>
          <div className="mb-4 min-w-0">
            <p className={`text-base sm:text-[18px] font-semibold break-words ${titleCls}`}>Occupancy Rate Trend</p>
            {periodHint && (
              <p className={`text-[13px] mt-1 break-words ${subText}`}>{periodHint}</p>
            )}
          </div>
          {!loading && chartData.length === 0 ? (
            <Empty description="No occupancy history available." />
          ) : (
            <div className="w-full min-w-0 h-[240px] sm:h-[300px] lg:h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridClr} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisClr, fontSize: 11 }}
                    axisLine={{ stroke: gridClr }}
                    tickLine={false}
                    minTickGap={28}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fill: axisClr, fontSize: 11 }}
                    axisLine={{ stroke: gridClr }}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    formatter={(v) => [`${Number(v)}%`, "Occupancy"]}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload;
                      return row?.date ?? row?.label ?? "";
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="rate"
                    stroke="#FF6B00"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#FF6B00" }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </Spin>
    </div>
  );
}
