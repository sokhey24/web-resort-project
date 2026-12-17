import { useMemo } from 'react';
import { useWebsiteContent } from '../../../hooks/useWebsiteContent.js';
import { useApp } from '../../../context/AppContext.jsx';
import {
  cmsText,
  getCmsMediaUrl,
  getCmsScalar,
  resolvePromoContent,
  resolveTrustPillars,
} from '../../../util/marketingContent.js';
import { resolveActivityImage } from '../../../util/media.js';
import heroImage from '../../../assets/images/hero_solara_resort_1790692958491.jpg';

export function useHomeCmsValue() {
  const { t, localize, language } = useApp();
  const {
    grouped: cmsGrouped,
    activities: cmsActivities,
    services: cmsServices,
    diningVenues: cmsDining,
    reviews: cmsReviews,
    error: cmsContentError,
    loading: cmsLoading,
    reload: reloadCms,
  } = useWebsiteContent();

  const hero = useMemo(
    () => ({
      badge: cmsText(
        cmsGrouped,
        'hero',
        'badge',
        'badge_km',
        language,
        t('brand.sub', 'Sanctuary of Mindful Luxury')
      ),
      title: cmsText(
        cmsGrouped,
        'hero',
        'title',
        'title_km',
        language,
        t('home.heroTitle', 'Find Your Sanctuary in Southeast Asia')
      ),
      subtitle: cmsText(
        cmsGrouped,
        'hero',
        'subtitle',
        'subtitle_km',
        language,
        t(
          'home.heroSubtitle',
          "Immerse yourself in world-class coastal villas, ancient forest pavilions, and tailored hospitality across Cambodia's most pristine horizons."
        )
      ),
      backgroundImage:
        getCmsMediaUrl(cmsGrouped, 'hero', 'background_image') ||
        getCmsMediaUrl(cmsGrouped, 'hero', 'image') ||
        heroImage,
      backgroundVideo:
        getCmsMediaUrl(cmsGrouped, 'hero', 'background_video') ||
        getCmsMediaUrl(cmsGrouped, 'hero', 'video'),
      mediaType: getCmsScalar(cmsGrouped, 'hero', 'media_type') === 'video' ? 'video' : 'image',
    }),
    [cmsGrouped, language, t]
  );

  const trustPillars = useMemo(
    () => resolveTrustPillars(cmsGrouped, { t, localize, language }),
    [cmsGrouped, t, localize, language]
  );

  const promo = useMemo(
    () => resolvePromoContent(cmsGrouped, { t, language }),
    [cmsGrouped, t, language]
  );

  const activities = useMemo(() => {
    return cmsActivities.map((a) => {
      const row = localize ? localize(a) : a;
      const image = row?.image ? resolveActivityImage(row.image) || row.image : row?.image;
      return image && image !== row.image ? { ...row, image } : row;
    });
  }, [cmsActivities, localize]);

  const services = useMemo(
    () => cmsServices.map((s) => (localize ? localize(s) : s)),
    [cmsServices, localize]
  );

  const diningVenues = useMemo(
    () => cmsDining.map((dv) => (localize ? localize(dv) : dv)),
    [cmsDining, localize]
  );

  const cmsReviewsLocalized = useMemo(
    () => cmsReviews.map((rev) => (localize ? localize(rev) : rev)),
    [cmsReviews, localize]
  );

  return {
    cmsGrouped,
    cmsContentError,
    cmsLoading,
    reloadCms,
    hero,
    trustPillars,
    promo,
    activities,
    services,
    diningVenues,
    cmsReviewsLocalized,
  };
}
