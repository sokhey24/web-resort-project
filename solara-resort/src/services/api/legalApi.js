import axiosClient from './axiosClient.js';

export async function fetchLegalDocument(slug) {
  const { data } = await axiosClient.get(`customer/legal/${encodeURIComponent(slug)}`);
  return data?.data ?? data;
}