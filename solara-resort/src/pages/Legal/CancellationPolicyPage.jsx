import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { LegalCmsPage, LEGAL_RELATED, mapRelatedLinks } from './LegalCmsPage.jsx';
import { CancellationStaticBody } from './legalStaticBodies.jsx';

export function CancellationPolicyPage() {
  const { t, language } = useApp();
  const km = language === 'km';

  const tiers = useMemo(
    () =>
      km
        ? [
            {
              title: 'លុបចោលដោយឥតគិតថ្លៃ',
              detail:
                'លុបចោលយ៉ាងហោចណាស់ ៧ ថ្ងៃមុនថ្ងៃ check-in → refund ពេញ (បើបានបង់) បន្ទាប់ពីដំណើរការហិរញ្ញវត្ថុ។',
            },
            {
              title: 'ក្នុងរយៈពេល ៤៨ ម៉ោងមុន check-in',
              detail: 'អាចត្រូវគិតថ្លៃ ១ យប់ (ឬសមាមាត្រតាមប្រភេទអត្រា)។',
            },
            {
              title: 'ថ្ងៃតែមួយ / No-show',
              detail: 'ការលុបចោលក្នុងថ្ងៃ check-in ឬមិនមកដល់ ជាទូទៅមិនទួលបាន refund។',
            },
          ]
        : [
            {
              title: 'Free cancellation',
              detail:
                'Cancel at least 7 days before your check-in date for a full refund of prepaid room charges (after finance processing), unless your rate was marked non-refundable at purchase.',
            },
            {
              title: 'Within 48 hours of arrival',
              detail:
                'Cancellations inside 48 hours of check-in may incur a one-night charge (or the rate-plan equivalent).',
            },
            {
              title: 'Same-day & no-show',
              detail: 'Same-day cancellations and no-shows are typically non-refundable.',
            },
          ],
    [km]
  );

  const staticFallback = {
    title: t('legal.cancellationTitle', 'Cancellation & Refund Policy'),
    subtitle: t(
      'legal.cancellationSubtitle',
      'Transparent deadlines for changing or cancelling a Solara stay — so you know exactly where you stand.'
    ),
    updatedLabel: `${t('legal.updated', 'Last updated')}: 15 November 2026`,
    body: <CancellationStaticBody km={km} tiers={tiers} />,
  };

  return (
    <LegalCmsPage
      slug="cancellation-policy"
      staticFallback={staticFallback}
      relatedLinks={mapRelatedLinks(LEGAL_RELATED.cancellation, t)}
    />
  );
}

export default CancellationPolicyPage;