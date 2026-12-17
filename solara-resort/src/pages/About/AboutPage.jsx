import React, { useCallback, useMemo } from 'react';
import { HeroSection } from '../../components/ui/HeroSection.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { MARKETING_IMAGES } from '../../constants/marketingImages.js';
import ROUTES from '../../config/routes.js';
import { useApp } from '../../context/AppContext.jsx';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import {
  cmsText,
  getCmsMediaUrl,
  resolveAboutCoreValues,
} from '../../util/marketingContent.js';
import { PageDataGate } from '../../components/common/PageDataGate.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { HERO_HEIGHT_MARKETING_CLASS } from '../../util/layoutMetrics.js';

function hasAboutCmsPayload(grouped) {
  const about = grouped?.about;
  if (!about || typeof about !== 'object') return false;
  return Object.keys(about).length > 0;
}

export const AboutPage = () => {
  const navigate = useNavigate();
  const { t, language } = useApp();
  const { grouped, loading, error, reload } = useWebsiteContent();

  useDocumentMeta({
    title: t('about.heroTitle', 'About Us — The Solara Story'),
    description: t(
      'about.pageSubtitle',
      'Born from an architectural passion to preserve native craftsmanship while crafting sanctuaries of peerless contemporary comfort.'
    ),
  });

  const handleExplore = useCallback(() => {
    navigate(ROUTES?.facilities || '/facilities');
  }, [navigate]);

  const coreValues = useMemo(
    () => resolveAboutCoreValues(grouped, { t, language }),
    [grouped, t, language]
  );

  const initialCmsLoading = loading && !hasAboutCmsPayload(grouped);

  const heroBadge = cmsText(
    grouped,
    'about',
    'hero_badge',
    'hero_badge_km',
    language,
    t('about.heritageBadge', 'The Solara Heritage')
  );
  const heroTitle = cmsText(
    grouped,
    'about',
    'hero_title',
    'hero_title_km',
    language,
    t('about.heroTitle', 'About Us — The Solara Story')
  );
  const heroSubtitle = cmsText(
    grouped,
    'about',
    'hero_subtitle',
    'hero_subtitle_km',
    language,
    t(
      'about.pageSubtitle',
      'Born from an architectural passion to preserve native craftsmanship while crafting sanctuaries of peerless contemporary comfort.'
    )
  );
  const heroImage =
    getCmsMediaUrl(grouped, 'about', 'hero_image') ||
    getCmsMediaUrl(grouped, 'about', 'image') ||
    MARKETING_IMAGES.hero;

  const genesisTag = cmsText(
    grouped,
    'about',
    'genesis_tag',
    'genesis_tag_km',
    language,
    t('about.genesisTag', 'Our Genesis')
  );
  const genesisTitle = cmsText(
    grouped,
    'about',
    'genesis_title',
    'genesis_title_km',
    language,
    t('about.genesisTitle', 'An Uncompromising Vision of Barefoot Refinement')
  );
  const p1 = cmsText(
    grouped,
    'about',
    'p1',
    'p1_km',
    language,
    t(
      'about.p1',
      'Founded in 2018 along the secluded turquoise bays of Koh Rong, Solara began with a singular premise: luxury hospitality should breathe in harmony with its ancestral environment, rather than dominate it.'
    )
  );
  const p2 = cmsText(
    grouped,
    'about',
    'p2',
    'p2_km',
    language,
    t(
      'about.p2',
      'Over the past decade, our collection has grown into five distinct sanctuaries across Cambodia—from the mist-shrouded peaks of Bokor Highlands to the sacred banyan forests of Siem Reap and the quiet seaside glamour of Kep.'
    )
  );
  const p3 = cmsText(
    grouped,
    'about',
    'p3',
    'p3_km',
    language,
    t(
      'about.p3',
      'Every pavilion, villa, and courtyard is hand-built in partnership with master Cambodian stone carvers, weavers, and bamboo artisans, blending timeless Khmer architectural balance with modern technological comfort.'
    )
  );

  const quoteText = cmsText(
    grouped,
    'about',
    'quote_text',
    'quote_text_km',
    language,
    t(
      'about.quoteText',
      '"We do not merely offer rooms. We craft moments of deep and lasting stillness."'
    )
  );
  const quoteAuthor = cmsText(
    grouped,
    'about',
    'quote_author',
    'quote_author_km',
    language,
    t('about.quoteAuthor', 'Experience our mindful hospitality firsthand at any of our five locations.')
  );

  return (
    <PageDataGate loading={initialCmsLoading} message={t('common.loadingAbout')}>
    <div className="w-full pb-page-safe">
      {error && !hasAboutCmsPayload(grouped) && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
          <ErrorState
            title={t('about.loadError', 'Unable to load About content')}
            message={error}
            onRetry={reload}
            retryText={t('common.tryAgain', 'Try Again')}
          />
        </div>
      )}

      <HeroSection
        image={heroImage}
        badge={heroBadge}
        title={heroTitle}
        subtitle={heroSubtitle}
        heightClass={HERO_HEIGHT_MARKETING_CLASS}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 mt-16 space-y-16 pb-16">
        <section className="space-y-6 text-left">
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
            {genesisTag}
          </span>
          <h2 className="text-3xl sm:text-4xl font-serif font-bold text-text tracking-tight">
            {genesisTitle}
          </h2>
          <div className="space-y-4 text-sm sm:text-base text-muted leading-relaxed font-light">
            <p>{p1}</p>
            <p>{p2}</p>
            <p>{p3}</p>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-border">
          {coreValues.map((value) => {
            const Icon = value.icon;
            return (
              <div
                key={value.id ?? value.title}
                className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-3"
              >
                <div className="w-10 h-10 rounded-lg bg-gold/15 text-gold flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden />
                </div>
                <h3 className="text-lg font-serif font-semibold text-text">{value.title}</h3>
                <p className="text-xs text-muted leading-relaxed">{value.description}</p>
              </div>
            );
          })}
        </section>

        <section className="bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-8 sm:p-12 rounded-[var(--radius-modal)] border border-gold/20 text-center space-y-4">
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
            {t('about.ourPromise', 'Our Promise')}
          </span>
          <blockquote className="text-2xl sm:text-3xl font-serif font-bold text-white max-w-xl mx-auto">
            {quoteText}
          </blockquote>
          <p className="text-xs text-slate-300 max-w-md mx-auto">{quoteAuthor}</p>
          <div className="pt-8 flex flex-col items-center gap-4">
            <Button
              variant="gold"
              size="md"
              type="button"
              onClick={handleExplore}
              className="px-8 py-3 shadow-lg hover:shadow-amber-500/10 transition-all duration-300"
            >
              {t('about.exploreSanctuaries', 'Explore Our Sanctuaries')}
            </Button>

            <nav
              aria-label={t('footer.legalHeading', 'Legal & Policies')}
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-stone-400 mt-2"
            >
              <Link
                to={ROUTES.privacy}
                className="hover:text-amber-300 transition-colors duration-200 underline-offset-4 hover:underline"
              >
                {t('footer.privacy', 'Privacy Policy')}
              </Link>
              <span className="text-stone-600 select-none" aria-hidden>
                •
              </span>
              <Link
                to={ROUTES.terms}
                className="hover:text-amber-300 transition-colors duration-200 underline-offset-4 hover:underline"
              >
                {t('footer.terms', 'Terms & Conditions')}
              </Link>
              <span className="text-stone-600 select-none" aria-hidden>
                •
              </span>
              <Link
                to={ROUTES.cancellationPolicy}
                className="hover:text-amber-300 transition-colors duration-200 underline-offset-4 hover:underline"
              >
                {t('footer.cancellation', 'Cancellation & Refunds')}
              </Link>
            </nav>
          </div>
        </section>
      </div>
    </div>
    </PageDataGate>
  );
};
