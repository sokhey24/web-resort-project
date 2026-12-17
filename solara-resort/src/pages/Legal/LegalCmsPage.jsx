import React, { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { LegalPageShell } from './LegalPageShell.jsx';
import { CleanMarkdownView } from '../../components/legal/CleanMarkdownView.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useLegalDocument } from '../../hooks/useLegalDocument.js';
import { ROUTES } from '../../config/routes.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { LuxuryDataLoader } from '../../components/common/LuxuryDataLoader.jsx';

function formatUpdated(iso, language) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString(language === 'km' ? 'km-KH' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return null;
  }
}

/**
 * Shared CMS + static fallback shell for Terms / Privacy / Cancellation.
 */
export function LegalCmsPage({ slug, staticFallback, relatedLinks }) {
  const { t, language } = useApp();
  const location = useLocation();
  const km = language === 'km';
  const { data, isLoading, isError } = useLegalDocument(slug);

  const hasCms = !isError && Boolean(data) && Boolean(data.content_en || data.content_km);

  const title = hasCms
    ? km
      ? data.title_km || data.title_en
      : data.title_en || data.title_km
    : null;

  const subtitle = hasCms
    ? km
      ? data.summary_km || data.summary_en
      : data.summary_en || data.summary_km
    : null;

  const updatedDate = formatUpdated(data?.updated_at, language);
  const updatedLabel = useMemo(() => {
    if (updatedDate) {
      return `${t('legal.updated', 'Last updated')}: ${updatedDate}`;
    }
    if (!hasCms) {
      return staticFallback?.updatedLabel ?? null;
    }
    return null;
  }, [updatedDate, hasCms, staticFallback?.updatedLabel, t]);

  const markdown = hasCms
    ? km
      ? data.content_km || data.content_en || ''
      : data.content_en || data.content_km || ''
    : '';

  const coverImage =
    (hasCms ? data?.cover_image : null) || staticFallback?.coverImage || null;

  const documentTitle = useMemo(
    () => title || staticFallback?.title || t('legal.eyebrow', 'Legal'),
    [title, staticFallback?.title, t]
  );
  const documentDescription = useMemo(
    () => subtitle || staticFallback?.subtitle || '',
    [subtitle, staticFallback?.subtitle]
  );

  useDocumentMeta({
    title: typeof documentTitle === 'string' ? documentTitle : String(documentTitle ?? ''),
    description: typeof documentDescription === 'string' ? documentDescription : '',
    canonicalPath: `${location.pathname}${location.search}`,
  });

  return (
    <LegalPageShell
      title={title || staticFallback.title}
      subtitle={subtitle || staticFallback.subtitle}
      updatedLabel={updatedLabel}
      coverImage={coverImage}
      relatedLinks={relatedLinks}
    >
      {isLoading ? (
        <LuxuryDataLoader
          message={t('common.loading', 'Loading sanctuary details...')}
          minHeight="min-h-[40vh]"
          skipHeaderOffset
        />
      ) : hasCms && markdown ? (
        <div className="transition-opacity duration-300 opacity-100">
          <CleanMarkdownView content={markdown} />
        </div>
      ) : (
        <div className="transition-opacity duration-300 opacity-100">{staticFallback.body}</div>
      )}
    </LegalPageShell>
  );
}

export const LEGAL_RELATED = {
  privacy: [
    { to: ROUTES.terms, labelKey: 'footer.terms', fallback: 'Terms & Conditions' },
    { to: ROUTES.cancellationPolicy, labelKey: 'footer.cancellation', fallback: 'Cancellation & Refunds' },
    { to: ROUTES.bookingLookup, labelKey: 'footer.lookup', fallback: 'Find Reservation' },
  ],
  terms: [
    { to: ROUTES.privacy, labelKey: 'footer.privacy', fallback: 'Privacy Policy' },
    { to: ROUTES.cancellationPolicy, labelKey: 'footer.cancellation', fallback: 'Cancellation & Refunds' },
    { to: ROUTES.bookingLookup, labelKey: 'footer.lookup', fallback: 'Find Reservation' },
  ],
  cancellation: [
    { to: ROUTES.terms, labelKey: 'footer.terms', fallback: 'Terms & Conditions' },
    { to: ROUTES.privacy, labelKey: 'footer.privacy', fallback: 'Privacy Policy' },
    { to: ROUTES.bookingLookup, labelKey: 'footer.lookup', fallback: 'Find Reservation' },
  ],
};

export function mapRelatedLinks(related, t) {
  return related.map((link) => ({
    to: link.to,
    label: t(link.labelKey, link.fallback),
  }));
}