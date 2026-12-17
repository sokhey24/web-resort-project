import React from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { LegalCmsPage, LEGAL_RELATED, mapRelatedLinks } from './LegalCmsPage.jsx';
import { PrivacyPolicyStaticBody } from './legalStaticBodies.jsx';

export function PrivacyPolicyPage() {
  const { t, language } = useApp();
  const km = language === 'km';

  const staticFallback = {
    title: t('legal.privacyTitle', 'Privacy Charter & Data Protection'),
    subtitle: t(
      'legal.privacySubtitle',
      'How Solara Luxury Resort protects and respects your personal sanctuary across bookings, stays, and our guest website.'
    ),
    updatedLabel: `${t('legal.updated', 'Last updated')}: 15 November 2026`,
    body: <PrivacyPolicyStaticBody km={km} />,
  };

  return (
    <LegalCmsPage
      slug="privacy-policy"
      staticFallback={staticFallback}
      relatedLinks={mapRelatedLinks(LEGAL_RELATED.privacy, t)}
    />
  );
}

export default PrivacyPolicyPage;