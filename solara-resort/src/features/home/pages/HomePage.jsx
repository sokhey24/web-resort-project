import React from 'react';
import { HomeCmsProvider, useHomeCms } from '../context/HomeCmsContext.jsx';
import { HomeDiningCartProvider } from '../context/HomeDiningCartContext.jsx';
import { HomeDiningCartBar } from '../components/HomeDiningCartBar.jsx';
import { HomeHeroSection } from '../components/HomeHeroSection.jsx';
import { HomeTrustPillarsSection } from '../components/HomeTrustPillarsSection.jsx';
import { HomeSanctuariesSection } from '../components/HomeSanctuariesSection.jsx';
import { HomeServicesSection } from '../components/HomeServicesSection.jsx';
import { HomeDiningExperienceSection } from '../components/HomeDiningExperienceSection.jsx';
import { HomePromoSection } from '../components/HomePromoSection.jsx';
import { HomeReviewsSection } from '../components/HomeReviewsSection.jsx';
import { HomeDocumentMeta } from '../components/HomeDocumentMeta.jsx';
import { PageDataGate } from '../../../components/common/PageDataGate.jsx';
import { useBranches } from '../../../hooks/useCatalog.js';
import { useImagePreload } from '../../../hooks/useImagePreload.js';
import { useApp } from '../../../context/AppContext.jsx';

/** Same params as HomeSanctuariesSection, so both share one cached request. */
const HOME_BRANCH_PARAMS = { per_page: 50 };

function HomeContent() {
  const { t } = useApp();
  const { cmsLoading, hero } = useHomeCms();
  const { loading: branchesLoading } = useBranches(HOME_BRANCH_PARAMS);
  const heroImageReady = useImagePreload(cmsLoading ? null : hero.backgroundImage);

  // CMS failures are handled by the app shell (Retry / continue with defaults); branch errors
  // stay inside HomeSanctuariesSection, so only first-load readiness blocks here.
  return (
    <PageDataGate
      loading={cmsLoading || branchesLoading || !heroImageReady}
      message={t('common.loadingHome', 'Preparing your sanctuary…')}
    >
      <HomeDocumentMeta />
      <div className="w-full flex flex-col relative">
        <HomeDiningCartBar />
        <HomeHeroSection />
        <HomeTrustPillarsSection />
        <HomeSanctuariesSection />
        <HomeServicesSection />
        <HomeDiningExperienceSection />
        <HomePromoSection />
        <HomeReviewsSection />
      </div>
    </PageDataGate>
  );
}

export const HomePage = () => (
  <HomeCmsProvider>
    <HomeDiningCartProvider>
      <HomeContent />
    </HomeDiningCartProvider>
  </HomeCmsProvider>
);
