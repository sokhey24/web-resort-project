import axiosClient from './axiosClient.js';

export async function fetchWebsiteContent() {
  const { data } = await axiosClient.get('website-content', {
    headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
  });
  return data?.data ?? data ?? {};
}
