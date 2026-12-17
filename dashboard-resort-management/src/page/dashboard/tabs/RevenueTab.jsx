import { useCallback, useEffect, useState } from "react";
import { Spin } from "antd";
import dayjs from "dayjs";
import { FaCalendarAlt, FaUsers } from "react-icons/fa";
import { request } from "../../../util/request";
import { buildQS, DateFilter } from "../../FilterData/Filter_data";
import { useRevenuePeriodComparison } from "../../../hooks/useRevenuePeriodComparison";
import { useBranchStore } from "../../../store/useBranchStore";
import DashboardStatCard from "../../../components/dashboard/DashboardStatCard";
import RevenueStatCard from "../../../components/dashboard/RevenueStatCard";
import DashboardRevenueChart from "../components/DashboardRevenueChart";

export default function RevenueTab({ dark, onOpenDetail, dateFilter, sharedDateFilter }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [localFilter, setLocalFilter] = useState({ date: null, month: null, year: null });
  const filter = sharedDateFilter ? (dateFilter ?? localFilter) : localFilter;
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);

  const load = (f = filter) => {
    setLoading(true);
    const qs = buildQS({ ...f, branchId: selectedBranchId });
    request(`admin/dashboard${qs}`, "get")
      .then((res) => {
        if (res?.success) setData(res.data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(filter);
  }, [selectedBranchId, filter.date, filter.month, filter.year]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFilter = (f) => {
    if (sharedDateFilter) return;
    setLocalFilter(f);
    load(f);
  };

  const monthly = data?.monthly_revenue ?? [];
  const stats = data?.statistics ?? {};
  const chartYear = filter.year || dayjs().year();
  const currentRevenue = stats.total_revenue ?? 0;
  const {
    comparison,
    comparisonLoading,
    comparisonError,
    periodLabel,
    canCompare,
  } = useRevenuePeriodComparison(filter, selectedBranchId, currentRevenue);

  const openDetail = useCallback(
    (key) => onOpenDetail?.(key, { filter, rawDashboardData: data }),
    [onOpenDetail, filter, data],
  );

  return (
    <Spin spinning={loading}>
      {!sharedDateFilter ? (
        <DateFilter filter={filter} onChange={handleFilter} dark={dark} />
      ) : null}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <DashboardStatCard title="Total Users" value={stats.total_users} icon={<FaUsers />} color="#fa8c16" dark={dark} loading={loading} detailKey="total_users" onClick={openDetail} />
        <DashboardStatCard title="Today Check-ins" value={stats.today_checkins} icon={<FaCalendarAlt />} color="#1677ff" dark={dark} loading={loading} detailKey="today_checkins" onClick={openDetail} />
        <DashboardStatCard title="Today Check-outs" value={stats.today_checkouts} icon={<FaCalendarAlt />} color="#722ed1" dark={dark} loading={loading} detailKey="today_checkouts" onClick={openDetail} />
        <RevenueStatCard
          revenue={currentRevenue}
          dark={dark}
          loading={loading}
          comparison={comparison}
          comparisonLoading={comparisonLoading}
          comparisonError={comparisonError}
          periodLabel={periodLabel}
          canCompare={canCompare}
          detailKey="total_revenue"
          onClick={openDetail}
        />
      </div>

      <DashboardRevenueChart monthlyRevenue={monthly} loading={loading} year={chartYear} dark={dark} />
    </Spin>
  );
}
