import React, { useEffect, useRef } from 'react';
import { Routes, Route, useLocation, useParams, Navigate } from 'react-router-dom';
import { MainLayout } from '../components/layout/MainLayout.jsx';
import { CustomerRoute } from '../components/auth/CustomerRoute.jsx';
import {
  HomePage,
  BranchesPage,
  BranchDetailPage,
  RoomsPage,
  RoomDetailPage,
  AboutPage,
  ActivitiesPage,
  ServicesPage,
  DiningPage,
  MenuListPage,
  MenuDetailPage,
  GalleryPage,
  ContactPage,
  LoginPage,
  RegisterPage,
  ForgotPasswordPage,
  VerifyOtpPage,
  VerifyEmailPage,
  ResetPasswordPage,
  BookingPage,
  BookingLookupPage,
  TermsPage,
  PrivacyPolicyPage,
  CancellationPolicyPage,
  PaymentPage,
  ConfirmationPage,
  AccountPage,
  NotFoundPage,
} from './lazyPages.js';

function BranchAliasRedirect() {
  const { id, slug } = useParams();
  const { search, hash } = useLocation();
  const normalizedHash = hash === '#rooms' ? '#available-rooms' : hash;
  return <Navigate to={`/facilities/${id || slug}${search}${normalizedHash}`} replace />;
}

function isAccountPortalPath(path) {
  return path === '/account' || path.startsWith('/account/');
}

function resetWindowScrollX() {
  if (typeof window === 'undefined' || window.scrollX === 0) return;
  window.scrollTo({ left: 0, top: window.scrollY, behavior: 'instant' });
}

function ScrollToTop() {
  const { pathname } = useLocation();
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    resetWindowScrollX();

    const onPageShow = (event) => {
      if (event.persisted) resetWindowScrollX();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  useEffect(() => {
    const previous = prevPathRef.current;
    prevPathRef.current = pathname;

    if (
      isAccountPortalPath(previous) &&
      isAccountPortalPath(pathname) &&
      previous !== pathname
    ) {
      return;
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
}

export function AppRouter() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<HomePage />} />
          <Route path="facilities" element={<BranchesPage />} />
          <Route path="facilities/:id" element={<BranchDetailPage />} />
          <Route path="branches" element={<Navigate to="/facilities" replace />} />
          <Route path="resorts" element={<Navigate to="/facilities" replace />} />
          <Route path="locations" element={<Navigate to="/facilities" replace />} />
          <Route path="branches/:id" element={<BranchAliasRedirect />} />
          <Route path="branch/:id" element={<BranchAliasRedirect />} />
          <Route path="locations/:slug" element={<BranchAliasRedirect />} />
          <Route path="resort/:id" element={<BranchAliasRedirect />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="room/:id" element={<RoomDetailPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="activities" element={<ActivitiesPage />} />
          <Route path="services" element={<ServicesPage />} />
          <Route path="dining" element={<DiningPage />} />
          <Route path="dining/menu" element={<MenuListPage />} />
          <Route path="dining/menu/:dishId" element={<MenuDetailPage />} />
          <Route path="gallery" element={<GalleryPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="verify-otp" element={<VerifyOtpPage />} />
          <Route path="verify-email" element={<VerifyEmailPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="booking" element={<BookingPage />} />
          <Route path="booking/lookup" element={<BookingLookupPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy" element={<PrivacyPolicyPage />} />
          <Route path="cancellation-policy" element={<CancellationPolicyPage />} />
          <Route element={<CustomerRoute />}>
            <Route path="payment" element={<PaymentPage />} />
            <Route path="booking-confirm" element={<ConfirmationPage />} />
            <Route path="account/*" element={<AccountPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  );
}
