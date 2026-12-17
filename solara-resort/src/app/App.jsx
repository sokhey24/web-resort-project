import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AppProviders } from './providers/AppProviders.jsx';
import { AppRouter } from './router.jsx';
import { RouteErrorBoundary } from '../components/common/RouteErrorBoundary.jsx';
import { useGeneralBranding } from '../hooks/useGeneralBranding.js';

function DocumentBranding() {
  useGeneralBranding();
  return null;
}

export default function App() {
  return (
    <AppProviders>
      <DocumentBranding />
      <RouteErrorBoundary scope="app">
        <BrowserRouter>
          <AppRouter />
        </BrowserRouter>
      </RouteErrorBoundary>
    </AppProviders>
  );
}
