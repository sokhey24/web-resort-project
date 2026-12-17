import { useCallback, useEffect, useRef, useState } from "react";
import { Spin } from "antd";
import dayjs from "dayjs";
import { request } from "../../../util/request";
import { buildQS, DateFilter } from "../../FilterData/Filter_data";
import { useRevenuePeriodComparison } from "../../../hooks/useRevenuePeriodComparison";
import useRole from "../../../util/useRole";
import { useBranchStore } from "../../../store/useBranchStore";
import LineChartPerformance from "../../Chart_Data/LineChartPerformance";
import NotificationCard from "../../../components/dashboard/NotificationCard";
import DashboardMetricsGrid from "../components/DashboardMetricsGrid";
import DashboardActivityLog from "../components/DashboardActivityLog";
import DashboardOperationsTable from "../components/DashboardOperationsTable";
export default function OverviewTab({ dark, onOpenDetail, dateFilter, sharedDateFilter }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [localFilter, setLocalFilter] = useState({ date: null, month: null, year: null });
  const filter = sharedDateFilter ? (dateFilter ?? localFilter) : localFilter;
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const { isAdmin } = useRole();
  const requestSeqRef = useRef(0);

  const load = useCallback((f = filter) => {
    const currentSeq = ++requestSeqRef.current;
    setLoading(true);
    const qs = buildQS({ ...f, branchId: selectedBranchId });

    request(`admin/dashboard${qs}`, "get")
      .then((res) => {
        if (currentSeq !== requestSeqRef.current) {
          return;
        }
        if (res?.success) {
          setData(res.data);
          setError(null);
        } else {
          setError(res?.errors?.message ?? "Failed to load dashboard data");
        }
        setLoading(false);
      })
      .catch((err) => {
        if (currentSeq !== requestSeqRef.current) {
          return;
        }
        setError(err?.message ?? "Failed to load dashboard data");
        setLoading(false);
      });
  }, [filter, selectedBranchId]);

  useEffect(() => {
    load(filter);
  }, [selectedBranchId, filter.date, filter.month, filter.year, load]);

  const handleFilter = (f) => {
    if (sharedDateFilter) return;
    setLocalFilter(f);
    load(f);
  };

  const stats = data?.statistics ?? {};
  const currentRevenue = stats.total_revenue ?? 0;
  const {
    comparison,
    comparisonLoading,
    comparisonError,
    periodLabel,
    canCompare,
  } = useRevenuePeriodComparison(filter, selectedBranchId, currentRevenue);

  const chartYear = filter.year || dayjs().year();

  const handleOpenDetail = useCallback(
    (key) => {
      onOpenDetail?.(key, {
        filter,
        rawDashboardData: data,
      });
    },
    [onOpenDetail, filter, data],
  );

  if (error) {
    return (
      <div className={`rounded-xl p-8 text-center ${dark ? "bg-gray-800 text-red-400" : "bg-white text-red-500"}`}>
        {error}
      </div>
    );
  }

  return (
    <Spin spinning={loading}>
      {!sharedDateFilter ? (
        <DateFilter filter={filter} onChange={handleFilter} dark={dark} />
      ) : null}
      <DashboardMetricsGrid
        stats={stats}
        dark={dark}
        loading={loading}
        currentRevenue={currentRevenue}
        comparison={comparison}
        comparisonLoading={comparisonLoading}
        comparisonError={comparisonError}
        periodLabel={periodLabel}
        canCompare={canCompare}
        onOpenDetail={handleOpenDetail}
      />

      <div className={`rounded-xl border mb-4 overflow-hidden ${dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC] shadow-sm"}`}>
        <LineChartPerformance
          monthlyPerformance={data?.monthly_performance ?? []}
          loading={loading}
          year={chartYear}
        />
      </div>

      <NotificationCard />

      <DashboardOperationsTable dark={dark} />

      {isAdmin && (
        <DashboardActivityLog
          activities={data?.recent_activities ?? []}
          bookings={data?.recent_bookings}
          dark={dark}
          showBookings
        />
      )}
    </Spin>
  );
}
