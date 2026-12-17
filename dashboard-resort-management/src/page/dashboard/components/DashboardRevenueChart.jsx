import { memo, useMemo, useState } from "react";
import { Button } from "antd";
import AdminMonthlyRevenueChart from "../../Chart_Data/AdminMonthlyRevenueChart";
import AreaChartAnalaysisPerformance from "../../Chart_Data/AreaChartAnalaysisPerformance";

const RANGES = ["daily", "weekly", "monthly"];

function DashboardRevenueChart({ monthlyRevenue, loading, year, dark }) {
  const [range, setRange] = useState("monthly");

  const chartData = useMemo(() => {
    if (!Array.isArray(monthlyRevenue)) return [];
    if (range === "monthly") return monthlyRevenue;
    if (range === "weekly") {
      return monthlyRevenue.map((row, i) => ({
        ...row,
        label: row.month ?? `W${i + 1}`,
      }));
    }
    return monthlyRevenue.slice(-7).map((row, i) => ({
      ...row,
      label: row.day ?? row.month ?? `D${i + 1}`,
    }));
  }, [monthlyRevenue, range]);

  const filterBtn = dark ? "text-gray-400 hover:text-gray-200" : "text-[#486581] hover:text-[#102A43]";
  const filterAct = dark ? "bg-gray-600 text-gray-100 shadow" : "bg-white text-[#102A43] shadow";
  const filterBg = dark ? "bg-gray-700" : "bg-[#F5F8FC]";

  return (
    <div>
      <div className={`inline-flex gap-1 rounded-lg p-1 mb-4 ${filterBg}`}>
        {RANGES.map((r) => (
          <Button
            key={r}
            type="text"
            onClick={() => setRange(r)}
            className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
              range === r ? filterAct : filterBtn
            }`}
          >
            {r}
          </Button>
        ))}
      </div>
      <div className="w-full">
        <AdminMonthlyRevenueChart monthlyRevenue={chartData} loading={loading} year={year} />
      </div>
      <div className="mt-4 w-full">
        <AreaChartAnalaysisPerformance monthlyRevenue={chartData} loading={loading} year={year} />
      </div>
    </div>
  );
}

export default memo(DashboardRevenueChart);
