import React from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { LegalCmsPage, LEGAL_RELATED, mapRelatedLinks } from './LegalCmsPage.jsx';
import { TermsStaticBody } from './legalStaticBodies.jsx';

export function TermsPage() {
  const { t, language } = useApp();
  const km = language === 'km';

  const staticFallback = {
    title: t('legal.termsTitle', 'Terms & Conditions'),
    subtitle: t(
      'legal.termsSubtitle',
      'These terms govern your stay, bookings, and use of Solara Resort & Spa sanctuaries across Cambodia.'
    ),
    updatedLabel: `${t('legal.updated', 'Last updated')}: 15 November 2026`,
    body: <TermsStaticBody km={km} />,
  };

  return (
    <LegalCmsPage
      slug="terms-conditions"
      staticFallback={staticFallback}
      relatedLinks={mapRelatedLinks(LEGAL_RELATED.terms, t)}
    />
  );
}

export default TermsPage;