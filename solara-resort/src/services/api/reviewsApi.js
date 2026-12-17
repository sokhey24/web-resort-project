import axiosClient from './axiosClient.js';

export async function fetchGuestReviews(params = {}) {
  const { data } = await axiosClient.get('customer/reviews', { params });
  return data;
}

export async function submitGuestReview(payload) {
  const { data } = await axiosClient.post('customer/reviews', payload);
  return data?.data ?? data;
}

export async function fetchMyGuestReviews(params = {}) {
  const { data } = await axiosClient.get('customer/reviews/mine', { params });
  return data;
}

export async function updateGuestReview(reviewId, payload) {
  const { data } = await axiosClient.patch(`customer/reviews/${reviewId}`, payload);
  return data?.data ?? data;
}

export async function deleteGuestReview(reviewId) {
  await axiosClient.delete(`customer/reviews/${reviewId}`);
}

export async function fetchDishReviews(dishId, params = {}) {
  const { data } = await axiosClient.get(`customer/menu-items/${dishId}/reviews`, { params });
  return data;
}

export async function fetchMyDishReview(dishId) {
  const { data } = await axiosClient.get(`customer/menu-items/${dishId}/reviews/mine`);
  return data;
}

export async function fetchDishReviewEligibility(dishId) {
  const { data } = await axiosClient.get(`customer/menu-items/${dishId}/review-eligibility`);
  return data;
}

export async function submitDishReview(dishId, payload) {
  const { data } = await axiosClient.post(`customer/menu-items/${dishId}/reviews`, payload);
  return data?.data ?? data;
}

export async function updateMyDishReview(reviewId, payload) {
  const { data } = await axiosClient.patch(`customer/menu-item-reviews/${reviewId}`, payload);
  return data?.data ?? data;
}

export async function deleteMyDishReview(reviewId) {
  await axiosClient.delete(`customer/menu-item-reviews/${reviewId}`);
}
