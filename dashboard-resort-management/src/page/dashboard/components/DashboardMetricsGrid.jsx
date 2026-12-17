import { memo } from "react";
import StatCardsGroup from "../../../components/dashboard/StatCardsGroup";

function DashboardMetricsGrid({
  stats,
  dark,
  loading,
  currentRevenue,
  comparison,
  comparisonLoading,
  comparisonError,
  periodLabel,
  canCompare,
  onOpenDetail,
}) {
  return (
    <StatCardsGroup
      stats={stats}
      dark={dark}
      loading={loading}
      currentRevenue={currentRevenue}
      comparison={comparison}
      comparisonLoading={comparisonLoading}
      comparisonError={comparisonError}
      periodLabel={periodLabel}
      canCompare={canCompare}
      onOpenDetail={onOpenDetail}
    />
  );
}

export default memo(DashboardMetricsGrid);
