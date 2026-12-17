import axiosClient from './axiosClient.js';

/**
 * @param {{ category?: string, kind?: string, page?: number, per_page?: number }} params
 */
export async function fetchGuestMessages(params = {}) {
  const { data } = await axiosClient.get('customer/messages', { params });
  return data;
}