import React from 'react';
import { HeroSection } from '../../../components/ui/HeroSection.jsx';
import { SearchWidget } from '../../search/components/SearchWidget.jsx';
import { useHomeCms } from '../context/HomeCmsContext.jsx';

export function HomeHeroSection() {
  const { hero } = useHomeCms();

  return (
    <HeroSection
      image={hero.backgroundImage}
      video={hero.backgroundVideo}
      mediaType={hero.mediaType || 'image'}
      badge={hero.badge}
      title={hero.title}
      subtitle={hero.subtitle}
    >
      <SearchWidget />
    </HeroSection>
  );
}
