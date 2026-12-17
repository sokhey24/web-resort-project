import { create } from "zustand";
import {
  fetchAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
  clearAllNotificationsApi,
  getNotificationPreferencesApi,
  updateNotificationPreferencesApi,
} from "../util/notificationApi";
import { playChimeForNewItems } from "../util/notificationSound";

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  email: true,
  in_app: true,
  sound: true,
  categories: {
    bookings: true,
    dining: true,
    activities: true,
    inquiries: true,
    system: true,
  },
};

const isError = (res) => Boolean(res?.status && res.status >= 400) || res?.status === 0;

function branchParam(branchId) {
  if (branchId === undefined || branchId === null || branchId === "" || branchId === "all") return undefined;
  return Number(branchId);
}

/** Merge a server payload over the defaults so every key is always defined. */
export function normalizePreferences(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...src,
    categories: {
      ...DEFAULT_NOTIFICATION_PREFERENCES.categories,
      ...(src.categories && typeof src.categories === "object" ? src.categories : {}),
    },
  };
}

/**
 * Normalise an API notification into the shape used by every notification UI.
 */
export function mapStoreNotification(n) {
  const d = { ...n, ...(n?.data && typeof n.data === "object" ? n.data : {}) };
  const type = d.type || d.category || "system";
  const category = d.category || type || "system";
  const guestName = d.guest_name || d.customer_name || d.user_name || "Guest";

  return {
    id: n.id,
    type,
    category,
    action: d.action || "system",
    title: d.title || "Notification",
    message: d.message || "",
    guest_avatar: d.guest_avatar || d.avatar_url || null,
    guest_name: guestName,
    user_name: d.user_name || guestName,
    amount: d.amount !== undefined && d.amount !== null ? Number(d.amount) : null,
    currency: d.currency || "USD",
    branch_id: d.branch_id ?? null,
    branch_name: d.branch_name || null,
    booking_code: d.booking_code ?? null,
    booking_id: d.booking_id ?? (d.entity_type === "booking" ? d.entity_id : null),
    order_id: d.order_id ?? (d.entity_type === "food_order" ? d.entity_id : null),
    order_number: d.order_number ?? null,
    table_number: d.table_number ?? null,
    status: d.status ?? null,
    entity_type: d.entity_type ?? null,
    entity_id: d.entity_id ?? null,
    url: d.url ?? null,
    read: Boolean(n.read ?? n.read_at),
    read_at: n.read_at ?? null,
    created_at: d.created_at ?? n.created_at ?? null,
    dismissed_at: n.dismissed_at || null,
  };
}

export const useNotificationStore = create((set, get) => ({
  notifications: [],
  unreadCount: 0,
  meta: { current_page: 1, last_page: 1, total: 0, per_page: 20 },
  loading: false,
  error: null,
  hasLoadedOnce: false,
  selectedBranchId: "all",
  activeCategory: "all",
  preferences: null,
  isPreferencesLoading: false,
  isPreferencesSaving: false,

  setSelectedBranchId: (branchId) => {
    set({ selectedBranchId: branchId ?? "all" });
    get().fetchNotifications({ page: 1, branchId });
  },

  setActiveCategory: (category) => {
    set({ activeCategory: category || "all" });
    get().fetchNotifications({ page: 1, category });
  },

  fetchNotifications: async (options = {}) => {
    const silent = Boolean(options.silent);
    const state = get();
    if (!silent) set({ loading: true, error: null });

    const branchId = options.branchId ?? state.selectedBranchId;
    const category = options.category ?? state.activeCategory;
    const page = options.page ?? state.meta.current_page ?? 1;
    const perPage = options.perPage ?? state.meta.per_page ?? 20;

    const res = await fetchAdminNotifications({
      page,
      per_page: perPage,
      unread: options.unreadOnly,
      branch_id: branchParam(branchId),
      category: category && category !== "all" ? category : undefined,
    });

    if (isError(res)) {
      set({ loading: false, error: res?.errors?.message ?? "Failed to load notifications" });
      return;
    }

    const items = (Array.isArray(res?.data) ? res.data : []).map(mapStoreNotification);
    const { notifications: prev, hasLoadedOnce, preferences } = get();

    if (hasLoadedOnce && !options.skipChime) {
      const known = new Set(prev.map((n) => n.id));
      const arrived = items.filter((n) => !n.read && !known.has(n.id));
      playChimeForNewItems(arrived, preferences);
    }

    set({
      notifications: items,
      unreadCount: typeof res?.unread_count === "number" ? res.unread_count : 0,
      meta: {
        current_page: res?.meta?.current_page ?? page,
        last_page: res?.meta?.last_page ?? 1,
        total: res?.meta?.total ?? items.length,
        per_page: res?.meta?.per_page ?? perPage,
      },
      selectedBranchId: branchId ?? "all",
      activeCategory: category ?? "all",
      loading: false,
      error: null,
      hasLoadedOnce: true,
    });
  },

  markAsRead: async (id) => {
    const prev = get().unreadCount;
    const item = get().notifications.find((n) => n.id === id);
    if (item && !item.read) {
      set({
        notifications: get().notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
        unreadCount: Math.max(0, prev - 1),
      });
    }
    const res = await markAdminNotificationRead(id);
    if (isError(res)) {
      get().fetchNotifications({ silent: true, skipChime: true });
      return;
    }
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      unreadCount: typeof res?.unread_count === "number" ? res.unread_count : state.unreadCount,
    }));
  },

  markRead: async (id) => get().markAsRead(id),

  markAllAsRead: async (branchId) => {
    const bid = branchParam(branchId ?? get().selectedBranchId);
    const res = await markAllAdminNotificationsRead({ branch_id: bid });
    if (isError(res)) return false;
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
      unreadCount: typeof res?.unread_count === "number" ? res.unread_count : 0,
    }));
    return true;
  },

  markAllRead: async () => get().markAllAsRead(),

  clearAll: async (branchId) => {
    const bid = branchParam(branchId ?? get().selectedBranchId);
    const res = await clearAllNotificationsApi({ branch_id: bid });
    if (isError(res)) return false;
    await get().fetchNotifications({ page: 1, silent: true, skipChime: true, branchId: branchId ?? get().selectedBranchId });
    return true;
  },

  fetchPreferences: async () => {
    set({ isPreferencesLoading: true });
    const res = await getNotificationPreferencesApi();
    if (isError(res)) {
      set({ isPreferencesLoading: false });
      return null;
    }
    const preferences = normalizePreferences(res?.data);
    set({ preferences, isPreferencesLoading: false });
    return preferences;
  },

  savePreferences: async (newPrefs) => {
    set({ isPreferencesSaving: true });
    const res = await updateNotificationPreferencesApi(newPrefs);
    if (isError(res)) {
      set({ isPreferencesSaving: false });
      return { ok: false, message: res?.errors?.message ?? "Failed to save preferences" };
    }
    const preferences = normalizePreferences(res?.data ?? newPrefs);
    set({ preferences, isPreferencesSaving: false });
    return { ok: true, preferences };
  },
}));
