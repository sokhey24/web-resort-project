import { useCallback, useEffect, useMemo, useState } from "react";
import { Spin } from "antd";
import { MdRestaurantMenu, MdAttachMoney, MdTableRestaurant, MdEventSeat } from "react-icons/md";
import { request } from "../../util/request";
import { useTranslation } from "../../i18n";
import { useDarkMode } from "../../util/DarkModeContext";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import ChartCircleRestaurant from "../Chart_Data/Chart_cirlce";
import DashboardStatCard from "../../components/dashboard/DashboardStatCard";
import KpiDetailModal from "../dashboard/components/KpiDetailModal";
import { useKpiDrilldown } from "../dashboard/hooks/useKpiDrilldown";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";

export default function RestaurantDashboard() {
  const { t } = useTranslation();
  const dark = useDarkMode();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const { openKpi, modalProps } = useKpiDrilldown();

  const restaurantKpis = useMemo(
    () => [
      { title: t("restaurant.totalMenu", "Total Menu Items"), valueKey: "total_menu", detailKey: "total_menu_items", icon: <MdRestaurantMenu />, color: "#1677ff" },
      { title: t("restaurant.ordersToday", "Orders Today"), valueKey: "orders_today", detailKey: "orders_today", icon: <MdRestaurantMenu />, color: "#52c41a" },
      { title: t("restaurant.tablesReserved", "Tables Reserved"), valueKey: "tables_reserved", detailKey: "reservations_today", icon: <MdTableRestaurant />, color: "#faad14" },
      { title: t("restaurant.revenueToday", "Revenue Today"), valueKey: "revenue_today", detailKey: "restaurant_revenue_today", format: (v) => `$${Number(v ?? 0).toLocaleString()}`, icon: <MdAttachMoney />, color: "#722ed1" },
      { title: t("restaurant.pendingOrders", "Pending Orders"), valueKey: "pending_orders", detailKey: "pending_food_orders", icon: <MdRestaurantMenu />, color: "#ff4d4f" },
      { title: t("restaurant.completedOrders", "Completed Orders"), valueKey: "completed_orders", detailKey: "completed_orders", icon: <MdRestaurantMenu />, color: "#13c2c2" },
      { title: t("restaurant.tablesAvailable", "Available Tables"), valueKey: "tables_available", detailKey: "tables_available", icon: <MdEventSeat />, color: "#10b981", clickable: true },
      { title: t("restaurant.totalRevenue", "Total Revenue"), valueKey: "total_revenue", detailKey: "restaurant_total_revenue", format: (v) => `$${Number(v ?? 0).toLocaleString()}`, icon: <MdAttachMoney />, color: "#52c41a" },
    ],
    [t],
  );

  const onOpenDetail = useCallback(
    (key, extra = {}) => {
      openKpi(key, { selectedBranchId, rawDashboardData: data, ...extra });
    },
    [openKpi, selectedBranchId, data],
  );

  useEffect(() => {
    setLoading(true);
    request(withBranchScope("restaurant/dashboard", selectedBranchId), "get").then((res) => {
      if (res) setData(res);
      setLoading(false);
    });
  }, [selectedBranchId]);

  const monthlyOrders = data.monthly_orders ?? [];
  const categoryDistribution = data.category_distribution ?? [];

  return (
    <Spin spinning={loading}>
      <div
        className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
        style={{ fontFamily: "Inter, Poppins, sans-serif" }}
      >
        <h2 className={`text-[26px] font-bold mb-5 ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
          {t("nav.restaurantDashboard", "Restaurant Dashboard")}
        </h2>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          {restaurantKpis.map((s) => {
            const raw = data[s.valueKey];
            const value = s.format ? s.format(raw) : raw ?? 0;
            const clickable = s.clickable !== false && Boolean(s.detailKey);
            return (
              <DashboardStatCard
                key={s.valueKey}
                title={s.title}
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

        <div className={`rounded-xl border p-5 ${dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC] shadow-sm"}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className="w-full overflow-hidden rounded-xl border p-5 shadow-sm transition-colors duration-200"
              style={{ background: dark ? "#1f2937" : "#ffffff", borderColor: dark ? "#374151" : "#e5e7eb" }}
            >
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold" style={{ color: dark ? "#f9fafb" : "#111827" }}>
                    {t("restaurant.orderOverview", "Order Overview")}
                  </h2>
                  <p className="mt-1 text-sm" style={{ color: dark ? "#9ca3af" : "#6b7280" }}>
                    {t("restaurant.monthlyOrdersTrend", "Monthly restaurant orders trend")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-orange-400" />
                  <span className="text-sm" style={{ color: dark ? "#d1d5db" : "#374151" }}>Orders</span>
                </div>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthlyOrders} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="ordersGradientR" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fb923c" stopOpacity={0.75} />
                        <stop offset="100%" stopColor="#fb923c" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={dark ? "#374151" : "#e5e7eb"} strokeDasharray="3 3" opacity={0.8} />
                    <XAxis dataKey="month" axisLine={{ stroke: dark ? "#9ca3af" : "#d1d5db" }} tickLine={false} tick={{ fill: dark ? "#d1d5db" : "#6b7280", fontSize: 12 }} />
                    <YAxis axisLine={{ stroke: dark ? "#9ca3af" : "#d1d5db" }} tickLine={false} tick={{ fill: dark ? "#d1d5db" : "#6b7280", fontSize: 12 }} width={40} />
                    <Tooltip
                      cursor={{ stroke: dark ? "#6b7280" : "#d1d5db", strokeWidth: 1 }}
                      contentStyle={{
                        backgroundColor: dark ? "#18181b" : "#ffffff",
                        border: `1px solid ${dark ? "#374151" : "#e5e7eb"}`,
                        borderRadius: "8px",
                        color: dark ? "#ffffff" : "#111827",
                        boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
                      }}
                      labelStyle={{ color: dark ? "#ffffff" : "#111827", fontWeight: 600, marginBottom: "6px" }}
                      itemStyle={{ color: dark ? "#d1d5db" : "#374151" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="orders"
                      name="Orders"
                      stroke="#fb923c"
                      strokeWidth={2}
                      fill="url(#ordersGradientR)"
                      fillOpacity={1}
                      activeDot={{ r: 5, fill: dark ? "#18181b" : "#ffffff", stroke: "#fb923c", strokeWidth: 3 }}
                      animationDuration={1200}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
            <ChartCircleRestaurant
              data={categoryDistribution}
              title={t("restaurant.salesByCategory", "Restaurant Sales")}
              subtitle={t("restaurant.categoryVolume", "Volume distribution by ordered items")}
            />
          </div>
        </div>
      </div>

      <KpiDetailModal {...modalProps} />
    </Spin>
  );
}
