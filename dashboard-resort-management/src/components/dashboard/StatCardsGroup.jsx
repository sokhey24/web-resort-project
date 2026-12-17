import {
  FaCalendarAlt, FaClock, FaUsers, FaBed, FaHome, FaConciergeBell,
} from "react-icons/fa";
import { MdOutlineBeachAccess } from "react-icons/md";
import { useTranslation } from "../../i18n";
import RevenueStatCard from "./RevenueStatCard";
import DashboardStatCard from "./DashboardStatCard";

/**
 * Overview tab KPI grids (resort + revenue metrics) — symmetrical 5×2 matrix.
 */
export default function StatCardsGroup({
  stats = {},
  dark,
  loading,
  currentRevenue = 0,
  comparison,
  comparisonLoading,
  comparisonError,
  periodLabel,
  canCompare,
  onOpenDetail,
}) {
  const { dict } = useTranslation();
  const s = dict?.stats ?? {};
  const open = onOpenDetail;

  return (
    <>
      {/* Row 1: Operational & room matrix (5 cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4 mb-4">
        <DashboardStatCard
          title={s.totalResorts || "Total Resorts"}
          value={stats.total_resorts ?? 0}
          icon={<MdOutlineBeachAccess />}
          color="#722ed1"
          dark={dark}
          loading={loading}
          detailKey="total_resorts"
          onClick={open}
        />
        <DashboardStatCard
          title={s.totalBranches || "Total Branches"}
          value={stats.total_branches ?? 0}
          icon={<FaHome />}
          color="#13c2c2"
          dark={dark}
          loading={loading}
          detailKey="total_branches"
          onClick={open}
        />
        <DashboardStatCard
          title={s.totalRooms || "Total Rooms"}
          value={stats.total_rooms ?? 0}
          icon={<FaBed />}
          color="#fa8c16"
          dark={dark}
          loading={loading}
          detailKey="total_rooms"
          onClick={open}
        />
        <DashboardStatCard
          title={s.totalBookings || "Total Bookings"}
          value={stats.total_bookings ?? 0}
          icon={<FaCalendarAlt />}
          color="#1677ff"
          dark={dark}
          loading={loading}
          detailKey="total_bookings"
          onClick={open}
        />
        <DashboardStatCard
          title={s.guests || "Guests"}
          value={stats.total_guests ?? stats.total_users ?? 0}
          icon={<FaUsers />}
          color="#52c41a"
          dark={dark}
          loading={loading}
          detailKey="total_guests"
          onClick={open}
        />
      </div>

      {/* Row 2: Financial & transaction matrix (5 cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4 mb-6">
        <RevenueStatCard
          title={s.totalRevenue || "Total Revenue"}
          revenue={currentRevenue}
          dark={dark}
          loading={loading}
          comparison={comparison}
          comparisonLoading={comparisonLoading}
          comparisonError={comparisonError}
          periodLabel={periodLabel}
          canCompare={canCompare}
          detailKey="total_revenue"
          onClick={open}
        />
        <DashboardStatCard
          title={s.foodOrders || "Food Orders"}
          value={stats.restaurant_orders ?? 0}
          icon={<FaConciergeBell />}
          color="#fa8c16"
          dark={dark}
          loading={loading}
          detailKey="restaurant_orders"
          onClick={open}
        />
        <DashboardStatCard
          title={s.occupancyRate || s.occupancy || "Occupancy Rate"}
          value={`${Number(stats.occupancy_rate ?? 0)}%`}
          icon={<FaBed />}
          color="#1677ff"
          dark={dark}
          loading={loading}
          detailKey="occupancy_rate"
          onClick={open}
        />
        <DashboardStatCard
          title={s.currentStays || "Current Stays"}
          value={stats.current_stays ?? 0}
          icon={<FaCalendarAlt />}
          color="#13c2c2"
          dark={dark}
          loading={loading}
          detailKey="current_stays"
          onClick={open}
        />
        <DashboardStatCard
          title={s.pendingPayments || "Outstanding Balance"}
          titleTooltip={
            s.outstandingBalanceHint ||
            "Total outstanding unpaid balance across active guest bookings and folios"
          }
          value={`$${Number(stats.pending_payments ?? 0).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`}
          icon={<FaClock />}
          color="#faad14"
          dark={dark}
          loading={loading}
          detailKey="pending_payments"
          onClick={open}
        />
      </div>
    </>
  );
}

export { DashboardStatCard };