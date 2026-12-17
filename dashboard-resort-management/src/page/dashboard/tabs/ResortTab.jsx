import { useCallback, useEffect, useState } from "react";
import { Spin } from "antd";
import {
  FaCalendarAlt, FaCheckCircle, FaTimesCircle, FaHome, FaClock,
  FaChartBar, FaMoneyBillWave, FaBed,
} from "react-icons/fa";
import { request } from "../../../util/request";
import { buildQS } from "../../FilterData/Filter_data";
import { useBranchStore } from "../../../store/useBranchStore";
import DashboardStatCard from "../../../components/dashboard/DashboardStatCard";
import Chart_data_resort from "../../Chart_Data/Chart_data_resort";

export default function ResortTab({ dark, onOpenDetail, dateFilter }) {
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(() => {
    setLoading(true);
    const qs = buildQS({ ...(dateFilter ?? {}), branchId: selectedBranchId });
    request(`resort/dashboard${qs}`, "get")
      .then((res) => {
        if (res && !res.errors) setData(res);
      })
      .finally(() => setLoading(false));
  }, [dateFilter, selectedBranchId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const d = data ?? {};

  const openDetail = useCallback(
    (key) => onOpenDetail?.(key, { rawDashboardData: data, filter: dateFilter }),
    [onOpenDetail, data, dateFilter],
  );

  return (
    <Spin spinning={loading}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <DashboardStatCard title="Available Rooms" value={d.rooms_available ?? 0} icon={<FaBed />} color="#52c41a" dark={dark} loading={loading} detailKey="rooms_available" onClick={openDetail} />
        <DashboardStatCard title="Occupied Rooms" value={d.rooms_occupied ?? 0} icon={<FaHome />} color="#1677ff" dark={dark} loading={loading} detailKey="rooms_occupied" onClick={openDetail} />
        <DashboardStatCard title="Maintenance" value={d.rooms_maintenance ?? 0} icon={<FaClock />} color="#faad14" dark={dark} loading={loading} detailKey="rooms_maintenance" onClick={openDetail} />
        <DashboardStatCard title="Active Bookings" value={d.active_bookings ?? 0} icon={<FaCalendarAlt />} color="#722ed1" dark={dark} loading={loading} detailKey="active_bookings" onClick={openDetail} />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <DashboardStatCard title="Check-in Today" value={d.checkin_today ?? 0} icon={<FaCheckCircle />} color="#13c2c2" dark={dark} loading={loading} detailKey="today_checkins" onClick={openDetail} />
        <DashboardStatCard title="Check-out Today" value={d.checkout_today ?? 0} icon={<FaTimesCircle />} color="#ff4d4f" dark={dark} loading={loading} detailKey="today_checkouts" onClick={openDetail} />
        <DashboardStatCard title="Today's Revenue" value={`$${Number(d.revenue_today ?? 0).toLocaleString()}`} icon={<FaMoneyBillWave />} color="#52c41a" dark={dark} loading={loading} detailKey="revenue_today" onClick={openDetail} />
        <DashboardStatCard title="Room Revenue" value={`$${Number(d.revenue_total ?? 0).toLocaleString()}`} icon={<FaMoneyBillWave />} color="#1677ff" dark={dark} loading={loading} detailKey="revenue_total" onClick={openDetail} />
        <DashboardStatCard title="Outstanding" value={`$${Number(d.outstanding_balance ?? 0).toLocaleString()}`} icon={<FaClock />} color="#faad14" dark={dark} loading={loading} detailKey="outstanding_balance" onClick={openDetail} />
        <DashboardStatCard title="Avg Rating" value={d.average_rating ? Number(d.average_rating).toFixed(1) : "—"} icon={<FaChartBar />} color="#fa8c16" dark={dark} loading={loading} clickable={false} />
        <DashboardStatCard title="Coupons Used" value={d.coupon_used ?? 0} icon={<FaMoneyBillWave />} color="#52c41a" dark={dark} loading={loading} clickable={false} />
      </div>
      <div className="mb-4">
        <Chart_data_resort
          monthlyRevenue={d.monthly_revenue}
          selectedBranchId={selectedBranchId}
        />
      </div>
    </Spin>
  );
}
