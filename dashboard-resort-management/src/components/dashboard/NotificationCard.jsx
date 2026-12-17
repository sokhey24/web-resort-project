import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Empty, message, Pagination, Popconfirm, Select, Button } from 'antd';
import { FiBell } from 'react-icons/fi';

import { useDarkMode } from '../../util/DarkModeContext';
import { useNotificationStore } from '../../store/NotificationStore';
import { useBranchStore } from '../../store/useBranchStore';
import usePermission from '../../util/usePermission';
import useRole from '../../util/useRole';
import NotificationItemRow from '../notifications/NotificationItemRow';

const ITEMS_PER_PAGE = 5;

const isDining = (n) =>
  ['food_order', 'dining', 'restaurant'].includes(String(n.type || '').toLowerCase()) ||
  n.category === 'dining';

const isBooking = (n) =>
  ['booking', 'room', 'payment'].includes(String(n.type || '').toLowerCase()) ||
  n.category === 'bookings' ||
  Boolean(n.booking_code);

function NotificationCard() {
  const navigate = useNavigate();
  const dark = useDarkMode();
  const { isAdmin } = useRole();
  const { can } = usePermission();

  const notifications = useNotificationStore((s) => s.notifications);
  const unreadTotal = useNotificationStore((s) => s.unreadCount);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const clearAll = useNotificationStore((s) => s.clearAll);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const branches = useBranchStore((s) => s.branches);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);

  const canFilterBranch =
    !branchScopeLocked && (isAdmin || can('admin.dashboard.view') || can('admin.resorts.view'));

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const [activeTab, setActiveTab] = useState('today');
  const [contentTab, setContentTab] = useState('booking');
  const [branchFilter, setBranchFilter] = useState('all');
  const [bookingPage, setBookingPage] = useState(1);
  const [roomPage, setRoomPage] = useState(1);

  const styles = {
    container: dark ? 'bg-gray-900 border-gray-700' : 'bg-white border-[#D9E2EC]',
    title: dark ? 'text-gray-100' : 'text-[#102A43]',
    divider: dark ? 'border-gray-700' : 'border-[#D9E2EC]',
    activeTab: dark
      ? 'border-[#FF6B00] text-[#FF6B00] bg-gray-800'
      : 'border-[#FF6B00] text-[#FF6B00] bg-white',
    inactiveTab: dark
      ? 'border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/70'
      : 'border-transparent text-[#486581] hover:text-[#102A43] hover:bg-white/70',
    badge: dark ? 'bg-gray-700 text-gray-300' : 'bg-[#F5F8FC] text-[#486581]',
  };

  const branchOptions = useMemo(() => {
    const fromStore = (branches || []).map((b) => ({ value: String(b.id), label: b.name }));
    const known = new Set(fromStore.map((o) => o.value));
    const fromNotifications = notifications
      .filter((n) => n.branch_id != null && !known.has(String(n.branch_id)))
      .map((n) => ({ value: String(n.branch_id), label: n.branch_name || `Branch #${n.branch_id}` }));
    const unique = [...new Map([...fromStore, ...fromNotifications].map((o) => [o.value, o])).values()];
    return [{ value: 'all', label: 'All branches' }, ...unique];
  }, [branches, notifications]);

  const todayStr = new Date().toDateString();

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (canFilterBranch && branchFilter !== 'all' && String(n.branch_id) !== branchFilter) {
        return false;
      }
      const isToday = n.created_at ? new Date(n.created_at).toDateString() === todayStr : true;
      return activeTab === 'today' ? isToday : !isToday;
    });
  }, [notifications, activeTab, todayStr, branchFilter, canFilterBranch]);

  const bookingNotifications = useMemo(
    () => filteredNotifications.filter(isBooking),
    [filteredNotifications]
  );
  const roomFoodNotifications = useMemo(
    () => filteredNotifications.filter(isDining),
    [filteredNotifications]
  );

  const unreadCount = unreadTotal;
  const bookingUnread = bookingNotifications.filter((n) => !n.read).length;
  const roomUnread = roomFoodNotifications.filter((n) => !n.read).length;

  const pageSlice = (list, page) => list.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const handleMarkAllRead = async () => {
    const ok = await markAllRead();
    if (ok) message.success('All notifications marked as read');
    else message.error('Could not mark notifications as read');
  };

  const handleClearAll = async () => {
    const ok = await clearAll();
    if (ok) {
      setBookingPage(1);
      setRoomPage(1);
      message.success('Notifications cleared');
    } else {
      message.error('Could not clear notifications');
    }
  };

  const renderList = (list, page, setPage, emptyText) => {
    if (list.length === 0) return <Empty description={emptyText} className="py-8" />;
    return (
      <div className="space-y-3">
        {pageSlice(list, page).map((n) => (
          <NotificationItemRow key={n.id} item={n} darkMode={dark} />
        ))}
        {list.length > ITEMS_PER_PAGE && (
          <Pagination
            current={page}
            total={list.length}
            pageSize={ITEMS_PER_PAGE}
            onChange={setPage}
            size="small"
            className="text-center"
          />
        )}
      </div>
    );
  };

  return (
    <div className={`rounded-xl border p-4 ${styles.container}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <FiBell className="text-[#FF6B00]" />
          <h2 className={`text-lg font-bold ${styles.title}`}>Notifications</h2>
          {unreadCount > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${styles.badge}`}>
              {unreadCount} unread
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {canFilterBranch && (
            <Select
              size="small"
              value={branchFilter}
              onChange={(v) => {
                setBranchFilter(v);
                setBookingPage(1);
                setRoomPage(1);
              }}
              options={branchOptions}
              style={{ minWidth: 150 }}
              aria-label="Filter notifications by branch"
            />
          )}
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            className="text-xs font-semibold text-[#FF6B00] hover:underline disabled:opacity-40 disabled:no-underline"
          >
            Mark all read
          </button>
          <Popconfirm
            title="Clear all notifications?"
            description="They will be removed from your inbox."
            okText="Clear all"
            okButtonProps={{ danger: true }}
            onConfirm={handleClearAll}
            disabled={notifications.length === 0}
          >
            <button
              type="button"
              disabled={notifications.length === 0}
              className="text-xs font-semibold text-gray-500 hover:underline disabled:opacity-40 disabled:no-underline"
            >
              Clear all
            </button>
          </Popconfirm>
        </div>
      </div>

      <div className={`flex gap-2 border-b mb-4 ${styles.divider}`}>
        {['today', 'previous'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setActiveTab(tab);
              setBookingPage(1);
              setRoomPage(1);
            }}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px capitalize ${
              activeTab === tab ? styles.activeTab : styles.inactiveTab
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className={`flex gap-2 mb-4 ${styles.divider} border-b pb-2`}>
        <button
          type="button"
          onClick={() => setContentTab('booking')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
            contentTab === 'booking' ? 'bg-[#FF6B00] text-white' : styles.badge
          }`}
        >
          Bookings {bookingUnread > 0 && `(${bookingUnread})`}
        </button>
        <button
          type="button"
          onClick={() => setContentTab('room_food')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
            contentTab === 'room_food' ? 'bg-[#FF6B00] text-white' : styles.badge
          }`}
        >
          Room &amp; food {roomUnread > 0 && `(${roomUnread})`}
        </button>
      </div>

      {contentTab === 'booking'
        ? renderList(bookingNotifications, bookingPage, setBookingPage, 'No booking notifications yet')
        : renderList(roomFoodNotifications, roomPage, setRoomPage, 'No room or food notifications')}

      <div className="mt-4 pt-3 border-t border-slate-500/10">
        <Button type="primary" ghost block onClick={() => navigate('/notifications')}>
          Open Full Notification Center
        </Button>
      </div>
    </div>
  );
}

export default NotificationCard;