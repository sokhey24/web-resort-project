import { useCallback, useEffect, useState } from "react";
import { Spin } from "antd";
import { FaCalendarAlt, FaClock, FaConciergeBell, FaMoneyBillWave } from "react-icons/fa";
import { MdTableRestaurant } from "react-icons/md";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { request } from "../../../util/request";
import { buildQS } from "../../FilterData/Filter_data";
import { useBranchStore } from "../../../store/useBranchStore";
import DashboardStatCard from "../../../components/dashboard/DashboardStatCard";
import ChartCircleRestaurant from "../../Chart_Data/Chart_cirlce";

export default function RestaurantTab({ dark, onOpenDetail }) {
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = buildQS({ branchId: selectedBranchId });
    request(`restaurant/dashboard${qs}`, "get")
      .then((res) => {
        if (res) setData(res);
      })
      .finally(() => setLoading(false));
  }, [selectedBranchId]);

  const d = data ?? {};
  const topItems = d.top_menu_items ?? [];
  const monthlyOrders = d.monthly_orders ?? [];
  const categoryDistribution = d.category_distribution ?? [];

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const thText = dark ? "text-gray-400 bg-gray-700/60" : "text-[#829AB1] bg-[#F5F8FC]";
  const tdText = dark ? "text-gray-300" : "text-[#486581]";
  const trHover = dark ? "border-gray-700 hover:bg-gray-700/40" : "border-gray-100 hover:bg-[#F5F8FC]";

  const openDetail = useCallback(
    (key) => onOpenDetail?.(key, { rawDashboardData: data }),
    [onOpenDetail, data],
  );

  return (
    <Spin spinning={loading}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <DashboardStatCard title="Orders Today" value={d.orders_today ?? 0} icon={<FaConciergeBell />} color="#fa8c16" dark={dark} loading={loading} detailKey="orders_today" onClick={openDetail} />
        <DashboardStatCard title="Pending Orders" value={d.pending_orders ?? 0} icon={<FaClock />} color="#faad14" dark={dark} loading={loading} detailKey="pending_food_orders" onClick={openDetail} />
        <DashboardStatCard title="Tables Available" value={d.tables_available ?? 0} icon={<MdTableRestaurant />} color="#52c41a" dark={dark} loading={loading} detailKey="tables_available" onClick={openDetail} />
        <DashboardStatCard title="Tables Occupied" value={d.tables_occupied ?? 0} icon={<MdTableRestaurant />} color="#1677ff" dark={dark} loading={loading} detailKey="tables_occupied" onClick={openDetail} />
      </div>
      <div className="grid grid-cols-2 gap-4 mb-6">
        <DashboardStatCard title="Reservations Today" value={d.reservations_today ?? 0} icon={<FaCalendarAlt />} color="#722ed1" dark={dark} loading={loading} detailKey="reservations_today" onClick={openDetail} />
        <DashboardStatCard title="Revenue Today" value={`$${Number(d.revenue_today ?? 0).toLocaleString()}`} icon={<FaMoneyBillWave />} color="#52c41a" dark={dark} loading={loading} detailKey="restaurant_revenue_today" onClick={openDetail} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div
          className="w-full overflow-hidden rounded-xl border p-5 shadow-sm transition-colors duration-200"
          style={{ background: dark ? "#1f2937" : "#ffffff", borderColor: dark ? "#374151" : "#e5e7eb" }}
        >
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold" style={{ color: dark ? "#f9fafb" : "#111827" }}>Order Overview</h2>
              <p className="mt-1 text-sm" style={{ color: dark ? "#9ca3af" : "#6b7280" }}>Monthly restaurant orders trend</p>
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyOrders} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="ordersGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" stopOpacity={0.75} />
                    <stop offset="100%" stopColor="#fb923c" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={dark ? "#374151" : "#e5e7eb"} strokeDasharray="3 3" opacity={0.8} />
                <XAxis dataKey="month" tickLine={false} tick={{ fill: dark ? "#d1d5db" : "#6b7280", fontSize: 12 }} />
                <YAxis tickLine={false} tick={{ fill: dark ? "#d1d5db" : "#6b7280", fontSize: 12 }} width={40} />
                <Tooltip />
                <Area type="monotone" dataKey="orders" name="Orders" stroke="#fb923c" strokeWidth={2} fill="url(#ordersGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <ChartCircleRestaurant data={categoryDistribution} />
      </div>

      {topItems.length > 0 && (
        <div className={`rounded-xl border overflow-hidden ${card}`}>
          <div className={`px-5 py-3 border-b text-sm font-semibold ${dark ? "border-gray-700 text-gray-200" : "border-[#D9E2EC] text-[#102A43]"}`}>
            Top Menu Items
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr>
                  {["#", "Item", "Category", "Price", "Orders"].map((h) => (
                    <th key={h} className={`px-4 py-2 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {topItems.map((item, i) => (
                  <tr key={item.id} className={`border-b transition-colors ${trHover}`}>
                    <td className={`px-4 py-3 text-sm ${tdText}`}>{i + 1}</td>
                    <td className={`px-4 py-3 text-sm font-medium ${tdText}`}>{item.name}</td>
                    <td className={`px-4 py-3 text-sm ${tdText}`}>{item.category?.name ?? "—"}</td>
                    <td className={`px-4 py-3 text-sm ${tdText}`}>${Number(item.price ?? 0).toLocaleString()}</td>
                    <td className={`px-4 py-3 text-sm font-semibold ${dark ? "text-orange-400" : "text-orange-600"}`}>{item.order_items_count ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Spin>
  );
}
