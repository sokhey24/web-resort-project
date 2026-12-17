import axiosClient from './axiosClient.js';
import { resolveStorageUrl } from '../../util/media.js';

export async function fetchFoodCategories(params = {}) {
  const query = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const { data } = await axiosClient.get('customer/food-categories', { params: query });
  return Array.isArray(data) ? data : data?.data ?? [];
}

export async function fetchMenuItems(params = {}) {
  const query = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const { data } = await axiosClient.get('customer/menu-items', { params: query });
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

/**
 * Live popular dishes (featured / best rated / most ordered), already branch-scoped,
 * availability-filtered and priced by the server.
 * @param {{ branch_id?: number|string, category?: string, limit?: number }} params
 */
export async function fetchPopularDishes(params = {}) {
  const query = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const { data } = await axiosClient.get('customer/menu/popular', { params: query });
  return Array.isArray(data) ? data : data?.data ?? [];
}

export async function fetchMenuItem(menuItemId) {
  const { data } = await axiosClient.get(`customer/menu-items/${menuItemId}`);
  return data?.data ?? data;
}

export function menuItemImageUrl(item) {
  // `image_url` is the server's absolute R2 URL; the bare `image` key only resolves against the local storage host.
  return resolveStorageUrl(item?.image_url) || resolveStorageUrl(item?.image) || null;
}

export async function fetchBranchRestaurantTables(branchId) {
  if (!branchId) return [];
  const { data } = await axiosClient.get(`customer/branches/${branchId}/tables`);
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

export async function submitGuestTableReservation(payload) {
  const { data } = await axiosClient.post('customer/table-reservation-requests', payload);
  return data;
}

/**
 * @param {object} payload Guest food order checkout body
 */
export async function createGuestFoodOrder(payload) {
  const { data } = await axiosClient.post('customer/food-orders', payload);
  return data;
}

export async function fetchGuestFoodOrders() {
  const { data } = await axiosClient.get('customer/food-orders');
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}
