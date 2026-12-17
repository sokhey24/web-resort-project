import { useCallback, useState } from "react";

export function useKpiDrilldown(defaultContext = {}) {
  const [activeKey, setActiveKey] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [context, setContext] = useState(defaultContext);

  const openKpi = useCallback((key, extraContext = {}) => {
    setActiveKey(key);
    setContext((prev) => ({ ...prev, ...defaultContext, ...extraContext }));
    setIsOpen(true);
  }, [defaultContext]);

  const closeKpi = useCallback(() => {
    setIsOpen(false);
    setActiveKey(null);
  }, []);

  return {
    activeKey,
    isOpen,
    openKpi,
    closeKpi,
    context,
    modalProps: {
      visible: isOpen,
      onClose: closeKpi,
      metricKey: activeKey,
      filterContext: context,
      rawDashboardData: context.rawDashboardData ?? null,
    },
  };
}
