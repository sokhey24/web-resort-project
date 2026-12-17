import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { UnifiedPageLoader } from '../common/UnifiedPageLoader.jsx';

export function CustomerRoute() {
  const { user, authStatus, t } = useApp();
  const location = useLocation();

  if (authStatus === 'loading') {
    return (
      <UnifiedPageLoader message={t('auth.sessionLoading', 'Verifying guest session...')} />
    );
  }

  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return <Outlet />;
}