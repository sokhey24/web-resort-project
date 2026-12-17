import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Table, Button } from "antd";
import { useNavigate } from "react-router-dom";
import { getKpiConfig, resolveKpiFetchTarget } from "../util/kpiDetailRegistry";
import { request } from "../../../util/request";
import usePermission from "../../../util/usePermission";

const CLIENT_PAGE_SIZE = 10;

/** Strict array normalizer — never pass Laravel paginator objects to Ant Design Table. */
function toSafeArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (Array.isArray(val.data)) return val.data;
  if (Array.isArray(val.data?.data)) return val.data.data;
  if (Array.isArray(val.items)) return val.items;
  if (Array.isArray(val.records)) return val.records;
  return [];
}

function commitTableRows(setRows, val) {
  setRows(toSafeArray(val));
}

function getNestedValue(record, dataIndex) {
  if (typeof dataIndex === "function") return dataIndex(record);
  if (Array.isArray(dataIndex)) {
    return dataIndex.reduce((acc, key) => (acc == null ? undefined : acc[key]), record);
  }
  if (dataIndex) return record?.[dataIndex];
  return undefined;
}

function buildDateParams(filterContext) {
  const f = filterContext?.filter ?? {};
  const params = {};
  if (f.date) params.date = f.date;
  if (f.month) params.month = f.month;
  if (f.year) params.year = f.year;
  return params;
}

function matchesDashboardDate(record, filter, field = "created_at") {
  if (!filter?.date && !filter?.month && !filter?.year) return true;
  const raw = record?.[field];
  if (!raw) return false;
  const iso = String(raw).slice(0, 10);
  if (filter.date) {
    return iso === filter.date;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return false;
  const month = d.getMonth() + 1;
  const year = d.getFullYear();
  if (filter.month && filter.year) {
    return month === Number(filter.month) && year === Number(filter.year);
  }
  if (filter.year) {
    return year === Number(filter.year);
  }
  return true;
}

function resolveColumns(config) {
  return (config?.columns ?? []).map((col) => {
    if (col.render) return col;
    if (!col.dataIndex) return col;
    return {
      ...col,
      render: (value, record) => {
        const v = value ?? getNestedValue(record, col.dataIndex);
        return v == null || v === "" ? "—" : v;
      },
    };
  });
}

function paginationTotalFrom(res, rowCount, targetPage = 1) {
  const paginator =
    res?.meta ??
    (res?.data && typeof res.data === "object" && !Array.isArray(res.data) ? res.data : null) ??
    res;

  const total = paginator?.total ?? res?.total ?? res?.data?.total ?? rowCount;
  const current =
    paginator?.current_page ?? res?.current_page ?? res?.data?.current_page ?? targetPage;
  const perPage =
    paginator?.per_page ?? res?.per_page ?? res?.data?.per_page ?? CLIENT_PAGE_SIZE;

  return {
    current: Number(current) || targetPage,
    pageSize: Number(perPage) || CLIENT_PAGE_SIZE,
    total: Number(total) || rowCount,
  };
}

function normalizeRows(res, config, filterContext) {
  const fromConfig =
    typeof config?.resolveRows === "function"
      ? config.resolveRows(res)
      : typeof config?.transformData === "function"
        ? config.transformData(res)
        : null;

  let items = Array.isArray(fromConfig) ? fromConfig : toSafeArray(res);
  items = toSafeArray(items);

  if (config?.postFetchFilter) {
    const filtered = config.postFetchFilter(items);
    items = toSafeArray(filtered);
  }
  if (config?.clientDateField && config?.appliesDateFilter) {
    const filter = filterContext?.filter ?? {};
    items = toSafeArray(items.filter((row) =>
      matchesDashboardDate(row, filter, config.clientDateField),
    ));
  }

  return items;
}

function recordRowKey(record) {
  const key =
    record?.id ??
    record?.booking_code ??
    record?.code ??
    record?.uuid ??
    record?.payment_id ??
    record?.order_code;
  if (key != null && key !== "") {
    return String(key);
  }
  const status = record?.status ?? "row";
  const checkIn = record?.check_in ?? record?.created_at ?? "";
  return `${status}-${checkIn}`;
}

export default function KpiDetailModal({
  visible,
  onClose,
  metricKey,
  filterContext,
  rawDashboardData,
}) {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: CLIENT_PAGE_SIZE,
    total: 0,
  });
  const clientRowsRef = useRef([]);
  const navigate = useNavigate();
  const { can, canAny } = usePermission();

  const config = useMemo(() => getKpiConfig(metricKey), [metricKey]);
  const tableColumns = useMemo(() => resolveColumns(config), [config]);

  const useClientPaging = useMemo(
    () => Boolean(config?.paginated === false || config?.postFetchFilter),
    [config],
  );

  const canOpenModule = useMemo(() => {
    if (!config?.targetRoute) return false;
    if (Array.isArray(config.permissions) && config.permissions.length) {
      return canAny(...config.permissions);
    }
    if (config.permission) return can(config.permission);
    return true;
  }, [config, can, canAny]);

  const applyClientPage = useCallback((targetPage) => {
    const all = toSafeArray(clientRowsRef.current);
    clientRowsRef.current = all;
    const start = (targetPage - 1) * CLIENT_PAGE_SIZE;
    commitTableRows(setRows, all.slice(start, start + CLIENT_PAGE_SIZE));
    setPagination({
      current: targetPage,
      pageSize: CLIENT_PAGE_SIZE,
      total: all.length,
    });
  }, []);

  const fetchKpiData = useCallback(
    async (targetPage = 1) => {
      if (!config || config.strategy === "in_memory_room_stats") return;

      setLoading(true);
      try {
        const params = {
          page: useClientPaging ? 1 : targetPage,
          per_page: useClientPaging ? 100 : CLIENT_PAGE_SIZE,
          ...config.defaultParams,
        };

        if (config.appliesDateFilter) {
          Object.assign(params, buildDateParams(filterContext));
        }

        const branchId = filterContext?.selectedBranchId ?? null;
        const { url, queryParams } = resolveKpiFetchTarget(config, params, branchId);
        if (!url) {
          clientRowsRef.current = [];
          commitTableRows(setRows, []);
          setPagination({ current: 1, pageSize: CLIENT_PAGE_SIZE, total: 0 });
          return;
        }

        const res = await request(url, "get", queryParams ?? undefined);
        if (res?.errors) {
          clientRowsRef.current = [];
          commitTableRows(setRows, []);
          setPagination({ current: 1, pageSize: CLIENT_PAGE_SIZE, total: 0 });
          return;
        }

        const safeItems = normalizeRows(res, config, filterContext);

        if (useClientPaging) {
          clientRowsRef.current = safeItems;
          applyClientPage(targetPage);
          return;
        }

        const meta = paginationTotalFrom(res, safeItems.length, targetPage);
        clientRowsRef.current = [];
        commitTableRows(setRows, safeItems);
        setPagination({
          current: meta.current,
          pageSize: meta.pageSize,
          total: meta.total,
        });
      } catch (err) {
        console.error("Failed to load KPI detail:", err);
        clientRowsRef.current = [];
        commitTableRows(setRows, []);
        setPagination((prev) => ({ ...prev, current: targetPage, total: 0 }));
      } finally {
        setLoading(false);
      }
    },
    [applyClientPage, config, filterContext, useClientPaging],
  );

  const handleTableChange = useCallback(
    (pager) => {
      if (config?.strategy === "in_memory_room_stats") return;
      const nextPage = Number(pager?.current) || 1;
      if (useClientPaging) {
        applyClientPage(nextPage);
        return;
      }
      fetchKpiData(nextPage);
    },
    [applyClientPage, config?.strategy, fetchKpiData, useClientPaging],
  );

  useEffect(() => {
    if (!visible || !config) return;

    if (config.strategy === "in_memory_room_stats") {
      const roomStats = toSafeArray(rawDashboardData?.room_statistics);
      const total = roomStats.reduce((sum, row) => sum + Number(row.count ?? 0), 0);
      const enriched = roomStats.map((row) => ({
        ...row,
        id: row.status,
        percentage:
          total > 0
            ? `${((Number(row.count ?? 0) / total) * 100).toFixed(1)}%`
            : "0%",
      }));
      clientRowsRef.current = enriched;
      commitTableRows(setRows, enriched.slice(0, CLIENT_PAGE_SIZE));
      setPagination({ current: 1, pageSize: CLIENT_PAGE_SIZE, total: enriched.length });
      setLoading(false);
      return;
    }

    clientRowsRef.current = [];
    fetchKpiData(1);
  }, [visible, metricKey, config, rawDashboardData, fetchKpiData]);

  if (!config) return null;

  const tableData = Array.isArray(rows) ? rows : [];

  const paginationConfig =
    config.strategy === "in_memory_room_stats"
      ? false
      : {
          current: pagination.current,
          pageSize: pagination.pageSize || CLIENT_PAGE_SIZE,
          total: pagination.total,
          showSizeChanger: false,
        };

  return (
    <Modal
      open={visible}
      onCancel={onClose}
      title={<span className="text-lg font-serif font-bold">{config.title}</span>}
      width={850}
      destroyOnHidden
      footer={[
        <Button key="close" onClick={onClose}>
          Close
        </Button>,
        config.targetRoute && canOpenModule ? (
          <Button
            key="navigate"
            type="primary"
            onClick={() => {
              onClose();
              navigate(config.targetRoute);
            }}
          >
            Open in Module
          </Button>
        ) : null,
      ]}
    >
      <Table
        rowKey={(record) => recordRowKey(record)}
        columns={tableColumns}
        dataSource={tableData}
        loading={loading}
        pagination={paginationConfig}
        onChange={handleTableChange}
        size="middle"
        scroll={{ x: true }}
      />
    </Modal>
  );
}