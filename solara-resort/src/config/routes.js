export const ROUTES = {
  home: '/',
  facilities: '/facilities',
  facilityDetail: (idOrSlug) => `/facilities/${idOrSlug}`,
  branches: '/facilities',
  branchDetail: (idOrSlug) => `/facilities/${idOrSlug}`,
  resorts: '/facilities',
  resortDetail: (id) => `/facilities/${id}`,
  locations: '/facilities',
  rooms: '/rooms',
  roomDetail: (id) => `/room/${id}`,
  about: '/about',
  activities: '/activities',
  services: '/services',
  dining: '/dining',
  menuList: '/dining/menu',
  menuDetail: (id) => `/dining/menu/${id}`,
  gallery: '/gallery',
  contact: '/contact',
  login: '/login',
  register: '/register',
  forgotPassword: '/forgot-password',
  verifyOtp: '/verify-otp',
  resetPassword: '/reset-password',
  booking: '/booking',
  bookingLookup: '/booking/lookup',
  payment: '/payment',
  bookingConfirm: '/booking-confirm',
  terms: '/terms',
  privacy: '/privacy',
  cancellationPolicy: '/cancellation-policy',
  account: '/account',
  accountBookings: '/account/bookings',
  accountNotifications: '/account/notifications',
  accountSettings: '/account/settings',
  accountFavorites: '/account/favorites',
  accountOrders: '/account/orders',
  accountMessages: '/account/messages',
};

/** Unified dining hub with optional branch scope (`branch_id=all` = every branch). */
export function menuListPath({ branchId, category } = {}) {
  const params = new URLSearchParams();
  if (branchId != null && branchId !== '') {
    params.set('branch_id', String(branchId));
  }
  if (category != null && category !== '' && category !== 'all') {
    params.set('category', String(category));
  }
  const query = params.toString();
  const base = ROUTES.dining;
  return query ? `${base}?${query}` : base;
}

export function diningPath({ branchId } = {}) {
  if (branchId != null && branchId !== '') {
    return `${ROUTES.dining}?branch_id=${encodeURIComponent(String(branchId))}`;
  }
  return ROUTES.dining;
}

export default ROUTES;
