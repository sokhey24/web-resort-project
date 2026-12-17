import { request } from "./request";
import { useBranchStore } from "../store/useBranchStore";
import { ProfileStore } from "../store/ProfileStore";

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "" || value === false) return;
    qs.set(key, value === true ? "1" : String(value));
  });
  const str = qs.toString();
  return str ? `?${str}` : "";
}

/**
 * Branch the current user's notification inbox is scoped to, or null when they see everything.
 * Mirrors the request interceptor: non-admins and branch-locked users are always scoped.
 */
export function getScopedNotificationBranchId() {
  const { selectedBranchId, branchScopeLocked } = useBranchStore.getState();
  if (!selectedBranchId) return null;
  const { profile, roles } = ProfileStore.getState();
  const isAdmin =
    profile?.role === "admin" ||
    roles?.includes?.("admin") ||
    Boolean(profile?.roles?.some((r) => r.name === "admin"));
  return !isAdmin || branchScopeLocked ? Number(selectedBranchId) : null;
}

export async function fetchAdminNotifications(params = {}) {
  return request(
    `admin/notifications${buildQuery({
      unread: params.unread,
      per_page: params.per_page,
      page: params.page,
      branch_id: params.branch_id,
    })}`,
    "get"
  );
}

export async function markAdminNotificationRead(id) {
  return request(`admin/notifications/${id}/read`, "patch");
}

export async function markAllAdminNotificationsRead(params = {}) {
  return request(`admin/notifications/read-all${buildQuery({ branch_id: params.branch_id })}`, "post");
}

/** Dismisses (soft-clears) every notification in the current user's inbox. */
export const clearAllNotificationsApi = async (params = {}) =>
  request(`admin/notifications${buildQuery({ branch_id: params.branch_id })}`, "delete");

export const getNotificationPreferencesApi = async () =>
  request("user/notification-preferences", "get");

export const updateNotificationPreferencesApi = async (preferences) =>
  request("user/notification-preferences", "put", preferences);

export const getNotificationsApi = fetchAdminNotifications;
export const markNotificationReadApi = markAdminNotificationRead;
export const markAllNotificationsReadApi = markAllAdminNotificationsRead;
