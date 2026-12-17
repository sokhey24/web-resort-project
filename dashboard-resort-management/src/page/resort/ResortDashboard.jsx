import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Spin } from "antd";
import { MdHotel, MdCalendarMonth, MdStar, MdLocalOffer, MdBarChart } from "react-icons/md";
import { request } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import { useBranchStore } from "../../store/useBranchStore";
import usePermission from "../../util/usePermission";
import Chart_data_resort from "../Chart_Data/Chart_data_resort";
import CustomerReviewRoom from "../Room/CustomerReviewRoom";
import { buildQS, DateFilter } from "../FilterData/Filter_data";
import DashboardStatCard from "../../components/dashboard/DashboardStatCard";
import KpiDetailModal from "../dashboard/components/KpiDetailModal";
import { useKpiDrilldown } from "../dashboard/hooks/useKpiDrilldown";

const RESORT_KPIS = [
  { title: "Available Rooms", valueKey: "rooms_available", detailKey: "rooms_available", icon: <MdHotel />, color: "#52c41a" },
  { title: "Occupied Rooms", valueKey: "rooms_occupied", detailKey: "rooms_occupied", icon: <MdHotel />, color: "#ff4d4f" },
  { title: "Reserved Rooms", valueKey: "rooms_reserved", detailKey: "rooms_reserved", icon: <MdHotel />, color: "#722ed1" },
  { title: "Occupancy", valueKey: "occupancy_rate", format: (v) => `${Number(v ?? 0)}%`, clickable: false, icon: <MdHotel />, color: "#1677ff" },
  { title: "Maintenance", valueKey: "rooms_maintenance", detailKey: "rooms_maintenance", icon: <MdHotel />, color: "#faad14" },
  { title: "Pending Bookings", valueKey: "pending_bookings", detailKey: "pending_bookings", icon: <MdCalendarMonth />, color: "#faad14" },
  { title: "Current Stays", valueKey: "current_stays", detailKey: "current_stays", icon: <MdHotel />, color: "#13c2c2" },
  { title: "Active Bookings", valueKey: "active_bookings", detailKey: "active_bookings", icon: <MdCalendarMonth />, color: "#1677ff" },
  { title: "Check-in Today", valueKey: "checkin_today", detailKey: "today_checkins", icon: <MdCalendarMonth />, color: "#1677ff" },
  { title: "Check-out Today", valueKey: "checkout_today", detailKey: "today_checkouts", icon: <MdCalendarMonth />, color: "#722ed1" },
  { title: "Today's Revenue", valueKey: "revenue_today", detailKey: "revenue_today", format: (v) => `$${Number(v ?? 0).toLocaleString()}`, icon: <MdLocalOffer />, color: "#52c41a" },
  { title: "Room Revenue", valueKey: "revenue_total", detailKey: "revenue_total", format: (v) => `$${Number(v ?? 0).toLocaleString()}`, icon: <MdLocalOffer />, color: "#1677ff" },
  { title: "Outstanding", valueKey: "outstanding_balance", detailKey: "outstanding_balance", format: (v) => `$${Number(v ?? 0).toLocaleString()}`, icon: <MdLocalOffer />, color: "#faad14" },
  { title: "Average Rating", valueKey: "average_rating", format: (v) => (v ? Number(v).toFixed(1) : "—"), clickable: false, icon: <MdStar />, color: "#faad14" },
  { title: "Coupons Used", valueKey: "coupon_used", clickable: false, icon: <MdLocalOffer />, color: "#13c2c2" },
];

function resolveKpiTitle(item, filter) {
  const periodScoped = Boolean(filter?.month || filter?.year);
  if (item.valueKey === "checkin_today") {
    return periodScoped ? "Check-ins in Period" : "Check-in Today";
  }
  if (item.valueKey === "checkout_today") {
    return periodScoped ? "Check-outs in Period" : "Check-out Today";
  }
  return item.title;
}

export default function ResortDashboard() {
  const dark = useDarkMode();
  const { canViewReports } = usePermission();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState({ date: null, month: null, year: null });
  const [error, setError] = useState("");
  const { openKpi, modalProps } = useKpiDrilldown();

  const showReportsLink = canViewReports();

  const onOpenDetail = useCallback(
    (key, extra = {}) => {
      openKpi(key, { selectedBranchId, filter, rawDashboardData: data, ...extra });
    },
    [openKpi, selectedBranchId, filter, data],
  );

  const load = (f = filter) => {
    setLoading(true);
    setError("");
    const url = `resort/dashboard${buildQS({ ...f, branchId: selectedBranchId })}`;
    request(url, "get").then((res) => {
      if (res?.errors) {
        setData({});
        setError(res.errors.message ?? "Unable to load resort dashboard.");
      } else if (res) {
        setData(res);
      }
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranchId]);

  const handleFilter = (f) => {
    setFilter(f);
    load(f);
  };

  return (
    <Spin spinning={loading}>
      <div
        className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
        style={{ fontFamily: "Inter, Poppins, sans-serif" }}
      >
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <h2 className={`text-[26px] font-bold m-0 ${dark ? "text-gray-100" : "text-[#102A43]"}`}>Resort Dashboard</h2>
          {showReportsLink && (
            <Link to="/reports">
              <Button type="default" icon={<MdBarChart />} aria-label="View full reports and export">
                View Full Reports &amp; Export
              </Button>
            </Link>
          )}
        </div>

        <DateFilter filter={filter} onChange={handleFilter} dark={dark} />

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{error}</div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          {RESORT_KPIS.map((s) => {
            const raw = data[s.valueKey];
            const value = s.format ? s.format(raw) : raw ?? 0;
            const clickable = s.clickable !== false && Boolean(s.detailKey);
            return (
              <DashboardStatCard
                key={s.valueKey}
                title={resolveKpiTitle(s, filter)}
                value={value}
                icon={s.icon}
                color={s.color}
                dark={dark}
                loading={loading}
                detailKey={s.detailKey}
                clickable={clickable}
                onClick={clickable ? onOpenDetail : undefined}
              />
            );
          })}
        </div>

        <div className={`rounded-xl border p-5 mb-4 ${dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC] shadow-sm"}`}>
          <Chart_data_resort
            className="min-w-full border-0 shadow-none p-0"
            monthlyRevenue={loading ? [] : (data.monthly_revenue ?? [])}
            selectedBranchId={selectedBranchId}
            chartYear={filter?.year}
          />
        </div>

        <div className={`rounded-xl border p-5 ${dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC] shadow-sm"}`}>
          <CustomerReviewRoom embedded />
        </div>
      </div>

      <KpiDetailModal {...modalProps} />
    </Spin>
  );
}