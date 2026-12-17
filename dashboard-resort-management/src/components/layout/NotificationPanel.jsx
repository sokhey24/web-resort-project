import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Modal, Tabs } from "antd";
import { MdNotificationsNone } from "react-icons/md";
import { useTranslation } from "../../i18n";
import { useDashboardTranslation } from "../../context/DashboardTranslationContext";
import NotificationItemRow from "../notifications/NotificationItemRow";

const PAGE_SIZE = 5;

export default function NotificationPanel({
  darkMode,
  notifications,
  markAllRead,
  clearAll,
  search,
  onSearchChange,
  actionFilter,
  onActionFilterChange,
  onClose,
  unreadCount = 0,
}) {
  const { t } = useTranslation();
  const { t: dt } = useDashboardTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState("all");
  const [page, setPage] = useState(1);

  const notifActionOptions = [
    { value: "all", label: t("notifications.filterAllActions", "All Actions") },
    { value: "created", label: t("notifications.actionCreated", "Created") },
    { value: "confirmed", label: t("notifications.actionConfirmed", "Confirmed") },
    { value: "paid", label: t("notifications.actionPaid", "Paid") },
    { value: "cancelled", label: t("notifications.actionCancelled", "Cancelled") },
  ];

  const baseFiltered = useMemo(() => {
    const kw = search.toLowerCase().trim();
    return notifications.filter((a) => {
      const matchSearch =
        !kw ||
        [a.guest_name, a.user_name, a.title, a.message, a.action, a.booking_code, a.status, a.branch_name].some(
          (v) => v && String(v).toLowerCase().includes(kw)
        );
      const matchAction =
        !actionFilter || actionFilter === "all" || a.action?.toLowerCase() === actionFilter;
      return matchSearch && matchAction;
    });
  }, [notifications, search, actionFilter]);

  const tabFiltered = useMemo(() => {
    if (tab === "unread") return baseFiltered.filter((n) => !n.read);
    if (tab === "bookings") {
      return baseFiltered.filter((n) => Boolean(n.booking_code) || n.type?.toLowerCase() === "booking");
    }
    return baseFiltered;
  }, [baseFiltered, tab]);

  const totalPages = Math.max(1, Math.ceil(tabFiltered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paged = tabFiltered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const onTabChange = (key) => {
    setTab(key);
    setPage(1);
  };

  const confirmClearAll = () => {
    Modal.confirm({
      title: t("notifications.clearAllTitle", "Clear all notifications?"),
      content: t(
        "notifications.clearAllConfirm",
        "This removes every notification from your inbox. This cannot be undone."
      ),
      okText: t("notifications.clearAll", "Clear all"),
      okButtonProps: { danger: true },
      cancelText: dt("common.cancel", t("button.cancel", "Cancel")),
      onOk: async () => {
        await clearAll?.();
        setPage(1);
      },
    });
  };

  const shell = darkMode
    ? "bg-slate-900 border-slate-800 text-slate-200"
    : "bg-white border-slate-200/80 text-slate-900";
  const hasItems = notifications.length > 0;
  const hasUnread = notifications.some((n) => !n.read);

  return (
    <div className={`w-[400px] rounded-xl border overflow-hidden shadow-xl ${shell}`}>
      <div className={`px-4 py-3 border-b ${darkMode ? "border-slate-800" : "border-slate-100"}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t("notifications.title", "Notifications")}
            </h3>
            <p className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
              {t("notifications.subtitle", "Recent system activities")}
              {unreadCount > 0 ? ` \u00b7 ${unreadCount} unread` : ""}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button type="link" size="small" disabled={!hasUnread} onClick={() => markAllRead?.()}>
              {t("notifications.markAllRead", "Mark all read")}
            </Button>
            <Button type="link" danger size="small" disabled={!hasItems} onClick={confirmClearAll}>
              {t("notifications.clearAll", "Clear all")}
            </Button>
          </div>
        </div>
      </div>

      <Tabs
        activeKey={tab}
        onChange={onTabChange}
        size="small"
        className="rms-notif-tabs px-2"
        items={[
          { key: "all", label: t("notifications.tabAll", "All") },
          { key: "unread", label: t("notifications.tabUnread", "Unread") },
          { key: "bookings", label: t("notifications.tabBookings", "Bookings") },
        ]}
      />

      <div className={`px-3 py-2 flex gap-2 border-b ${darkMode ? "border-slate-800" : "border-slate-100"}`}>
        <input
          type="text"
          placeholder={dt("header.search_placeholder", t("notifications.searchPlaceholder", "Search..."))}
          value={search}
          onChange={(e) => {
            onSearchChange(e.target.value);
            setPage(1);
          }}
          className={`flex-1 text-xs px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-amber-500/30 ${
            darkMode
              ? "bg-slate-800 border-slate-700 text-slate-200 placeholder-slate-500"
              : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
          }`}
        />
        <select
          value={actionFilter}
          onChange={(e) => {
            onActionFilterChange(e.target.value);
            setPage(1);
          }}
          className={`text-xs px-2 py-1.5 rounded-lg border outline-none ${
            darkMode
              ? "bg-slate-800 border-slate-700 text-slate-200"
              : "bg-slate-50 border-slate-200 text-slate-900"
          }`}
        >
          {notifActionOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="max-h-[360px] overflow-y-auto">
        {paged.length === 0 ? (
          <div className="py-12 text-center px-4">
            <MdNotificationsNone
              className={`mx-auto mb-2 text-3xl ${darkMode ? "text-slate-600" : "text-slate-300"}`}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("notifications.empty", "No notifications found")}
            </p>
          </div>
        ) : (
          paged.map((n) => (
            <NotificationItemRow key={n.id} item={n} darkMode={darkMode} compact onAfterClick={onClose} />
          ))
        )}
      </div>

      <div className={`px-4 py-2.5 border-t ${darkMode ? "border-slate-800 bg-slate-900/50" : "border-slate-100 bg-slate-50/80"}`}>
        <Button
          type="link"
          block
          className="!font-semibold !text-amber-600"
          onClick={() => {
            navigate("/notifications");
            onClose?.();
          }}
        >
          {t("notifications.viewAll", "View all notifications \u2192")}
        </Button>
      </div>

      {tabFiltered.length > 0 && (
        <div
          className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-t ${
            darkMode ? "border-slate-800" : "border-slate-100"
          }`}
        >
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {(currentPage - 1) * PAGE_SIZE + 1}&ndash;{Math.min(currentPage * PAGE_SIZE, tabFiltered.length)}{" "}
            {t("notifications.of", "of")} {tabFiltered.length}
          </span>
          <div className="flex items-center gap-1">
            <Button type="text" size="small" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
              {t("button.previous", "Previous")}
            </Button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {currentPage} / {totalPages}
            </span>
            <Button
              type="text"
              size="small"
              disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}
            >
              {t("button.next", "Next")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
