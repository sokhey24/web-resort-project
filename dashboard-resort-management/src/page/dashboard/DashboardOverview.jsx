import { useCallback, useState } from "react";
import { Tabs } from "antd";
import { FaCalendarAlt, FaChartLine, FaDollarSign, FaHome } from "react-icons/fa";
import { BiSolidDashboard } from "react-icons/bi";
import { BsShopWindow } from "react-icons/bs";
import { useDarkMode } from "../../util/DarkModeContext";
import { useBranchStore } from "../../store/useBranchStore";
import { DateFilter } from "../FilterData/Filter_data";
import PaymentTab from "../Payment/PaymentTab";
import OverviewTab from "./tabs/OverviewTab";
import RevenueTab from "./tabs/RevenueTab";
import ResortTab from "./tabs/ResortTab";
import RestaurantTab from "./tabs/RestaurantTab";
import ReservationTab from "./tabs/ReservationTab";
import KpiDetailModal from "./components/KpiDetailModal";
import { useKpiDrilldown } from "./hooks/useKpiDrilldown";

const EMPTY_DATE_FILTER = { date: null, month: null, year: null };

export default function DashboardOverview() {
  const dark = useDarkMode();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const { openKpi, modalProps } = useKpiDrilldown();
  const [dateFilter, setDateFilter] = useState(EMPTY_DATE_FILTER);

  const onOpenDetail = useCallback(
    (key, extra = {}) => {
      openKpi(key, { selectedBranchId, ...extra });
    },
    [openKpi, selectedBranchId],
  );

  const tabLabelCls = dark ? "text-gray-300" : "text-[#486581]";
  const panelCls = `pt-4 rounded-b-xl p-4 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`;

  return (
    <div
      className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <DateFilter filter={dateFilter} onChange={setDateFilter} dark={dark} />

      <Tabs
        defaultActiveKey="overview"
        destroyInactiveTabPane={false}
        tabBarStyle={{
          padding: "0 16px",
          borderBottom: dark ? "1px solid #374151" : "1px solid #D9E2EC",
        }}
        items={[
          {
            key: "overview",
            label: (
              <span className={`flex items-center gap-1 ${tabLabelCls}`}>
                <BiSolidDashboard /> Overview
              </span>
            ),
            children: (
              <div className={panelCls}>
                <OverviewTab
                  dark={dark}
                  onOpenDetail={onOpenDetail}
                  dateFilter={dateFilter}
                  sharedDateFilter
                />
              </div>
            ),
          },
          {
            key: "revenue",
            label: (
              <span className={`flex items-center gap-1 ${tabLabelCls}`}>
                <FaChartLine /> Revenue Analytics
              </span>
            ),
            children: (
              <div className={panelCls}>
                <RevenueTab
                  dark={dark}
                  onOpenDetail={onOpenDetail}
                  dateFilter={dateFilter}
                  sharedDateFilter
                />
              </div>
            ),
          },
          {
            key: "resort",
            label: (
              <span className={`flex items-center gap-1 ${tabLabelCls}`}>
                <FaHome /> Resort
              </span>
            ),
            children: (
              <div className={panelCls}>
                <ResortTab dark={dark} onOpenDetail={onOpenDetail} dateFilter={dateFilter} />
              </div>
            ),
          },
          {
            key: "restaurant",
            label: (
              <span className={`flex items-center gap-1 ${tabLabelCls}`}>
                <BsShopWindow /> Restaurant
              </span>
            ),
            children: (
              <div className={panelCls}>
                <RestaurantTab dark={dark} onOpenDetail={onOpenDetail} />
              </div>
            ),
          },
          {
            key: "reservation",
            label: (
              <span className={`flex items-center gap-1 ${tabLabelCls}`}>
                <FaCalendarAlt /> Reservation
              </span>
            ),
            children: (
              <div className={panelCls}>
                <ReservationTab
                  dark={dark}
                  onOpenDetail={onOpenDetail}
                  dateFilter={dateFilter}
                  sharedDateFilter
                />
              </div>
            ),
          },
          {
            key: "payment",
            label: (
              <span className={`flex items-center gap-1 ${tabLabelCls}`}>
                <FaDollarSign /> Payment
              </span>
            ),
            children: (
              <div className={panelCls}>
                <PaymentTab dark={dark} />
              </div>
            ),
          },
        ]}
      />

      <KpiDetailModal {...modalProps} />
    </div>
  );
}