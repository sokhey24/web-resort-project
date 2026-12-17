import axiosClient from './axiosClient.js';

export async function validateCustomerCoupon(payload) {
  const { data } = await axiosClient.post('customer/coupons/validate', payload);
  return data;
}
