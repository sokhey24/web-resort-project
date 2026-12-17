import { useEffect, useState } from 'react';
import { ensurePricingSettings, getGeneralBranding } from '../store/pricingSettings.js';

function applyDocumentBranding({ logoUrl, resortName }) {
  if (typeof document === 'undefined') return;

  if (logoUrl) {
    document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((link) => {
      link.href = logoUrl;
    });
    const splashLogo = document.querySelector('#app-splash .app-splash-logo');
    if (splashLogo) {
      splashLogo.src = logoUrl;
      splashLogo.hidden = false;
    }
  }

  if (resortName) {
    document.title = resortName;
    const splashName = document.querySelector('#app-splash .app-splash-name');
    if (splashName) splashName.textContent = resortName;
  }
}

/** Public branding from General Settings (`logo_url`, `resort_name`). */
export function useGeneralBranding() {
  const [branding, setBranding] = useState(() => getGeneralBranding());

  useEffect(() => {
    let cancelled = false;
    ensurePricingSettings().then(() => {
      if (cancelled) return;
      const next = getGeneralBranding();
      setBranding(next);
      applyDocumentBranding(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return branding;
}
