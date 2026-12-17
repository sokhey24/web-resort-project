import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Input, Modal, Pagination, Select, Skeleton, Tabs, Tag, message } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import { useNotificationStore } from "../../store/NotificationStore";
import NotificationItemRow from "../../components/notifications/NotificationItemRow";
import { useBranchStore } from "../../store/useBranchStore";
import useRole from "../../util/useRole";
import usePermission from "../../util/usePermission";

const CATEGORY_TABS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "bookings", label: "Bookings" },
  { key: "dining", label: "Dining & Food" },
  { key: "activities", label: "Activities" },
  { key: "system", label: "System" },
];

export default function NotificationPage() {
  const dark = useDarkMode();
  const { isAdmin } = useRole();
  const { can } = usePermission();
  const branches = useBranchStore((s) => s.branches);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);

  const notifications = useNotificationStore((s) => s.notifications);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const meta = useNotificationStore((s) => s.meta);
  const loading = useNotificationStore((s) => s.loading);
  const error = useNotificationStore((s) => s.error);
  const selectedBranchId = useNotificationStore((s) => s.selectedBranchId);
  const activeCategory = useNotificationStore((s) => s.activeCategory);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const setSelectedBranchId = useNotificationStore((s) => s.setSelectedBranchId);
  const setActiveCategory = useNotificationStore((s) => s.setActiveCategory);
  const markAllAsRead = useNotificationStore((s) => s.markAllAsRead);
  const clearAll = useNotificationStore((s) => s.clearAll);

  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");

  const canFilterBranch =
    !branchScopeLocked && (isAdmin || can("admin.dashboard.view") || can("admin.resorts.view"));

  const load = useCallback(
    (page = 1) => {
      const category = tab === "unread" ? activeCategory : tab;
      fetchNotifications({
        page,
        category: category === "unread" ? activeCategory : category,
        unreadOnly: tab === "unread",
        branchId: selectedBranchId,
      });
    },
    [fetchNotifications, tab, activeCategory, selectedBranchId]
  );

  useEffect(() => {
    load(1);
  }, [load]);

  const branchOptions = useMemo(
    () => [
      { value: "all", label: "\u{1F3E2} All Resort Branches" },
      ...(branches || []).map((b) => ({ value: String(b.id), label: b.name })),
    ],
    [branches]
  );

  const visible = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (tab === "unread" && n.read) return false;
      if (!kw) return true;
      return [n.guest_name, n.title, n.message, n.booking_code, n.branch_name, n.order_number].some(
        (v) => v && String(v).toLowerCase().includes(kw)
      );
    });
  }, [notifications, search, tab]);

  const shell = dark ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-900";

  const confirmClear = () => {
    Modal.confirm({
      title: "Clear all notifications?",
      content: "This dismisses every notification in your current branch scope.",
      okText: "Clear all",
      okButtonProps: { danger: true },
      onOk: async () => {
        const ok = await clearAll(selectedBranchId);
        if (ok) message.success("Notifications cleared");
        else message.error("Could not clear notifications");
      },
    });
  };

  return (
    <div className={`rounded-2xl border p-5 sm:p-8 ${shell}`}>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notification Center</h1>
          <p className="text-sm opacity-70 mt-1">
            {unreadCount > 0 ? (
              <Tag color="orange">{unreadCount} unread</Tag>
            ) : (
              "You're all caught up"
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={unreadCount === 0} onClick={() => markAllAsRead(selectedBranchId)}>
            Mark all as read
          </Button>
          <Button danger disabled={notifications.length === 0} onClick={confirmClear}>
            Clear all notifications
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-5">
        {canFilterBranch ? (
          <Select
            value={String(selectedBranchId)}
            onChange={(v) => setSelectedBranchId(v)}
            options={branchOptions}
            style={{ minWidth: 220 }}
            aria-label="Branch filter"
          />
        ) : (
          <Tag className="!px-3 !py-1">
            {branches?.[0]?.name || "Your branch"}
          </Tag>
        )}
        <Input.Search
          allowClear
          placeholder="Search notifications..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
      </div>

      <Tabs
        activeKey={tab}
        onChange={(key) => {
          setTab(key);
          if (key !== "unread" && key !== "all") setActiveCategory(key);
          load(1);
        }}
        items={CATEGORY_TABS.map((t) => ({ key: t.key, label: t.label }))}
        className="mb-4"
      />

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-500 flex justify-between">
          <span>{error}</span>
          <Button size="small" onClick={() => load(meta.current_page)}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : visible.length === 0 ? (
        <div className="py-16 text-center text-sm opacity-60">No notifications match this view.</div>
      ) : (
        <div className="divide-y divide-slate-200/10 rounded-xl border border-slate-500/10 overflow-hidden">
          {visible.map((n) => (
            <NotificationItemRow key={n.id} item={n} darkMode={dark} />
          ))}
        </div>
      )}

      {!loading && meta.last_page > 1 && (
        <div className="flex justify-center mt-6">
          <Pagination
            current={meta.current_page}
            total={meta.total}
            pageSize={meta.per_page}
            onChange={(page) => load(page)}
            showSizeChanger={false}
            showTotal={(total) => `${total} notifications`}
          />
        </div>
      )}
    </div>
  );
}
