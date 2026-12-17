import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../../../context/AppContext.jsx';
import { useDocumentMeta } from '../../../hooks/useDocumentMeta.js';
import { resolveActivityImage } from '../../../util/media.js';
import { useHomeCms } from '../context/HomeCmsContext.jsx';

/** Sets SPA document + Open Graph tags for the home route (inside HomeCmsProvider). */
export function HomeDocumentMeta() {
  const { t } = useApp();
  const { hero } = useHomeCms();
  const location = useLocation();

  const ogImage = useMemo(() => resolveActivityImage(hero.backgroundImage), [hero.backgroundImage]);

  useDocumentMeta({
    title: t('brand.name', 'Solara'),
    description: hero.subtitle,
    canonicalPath: `${location.pathname}${location.search}`,
    ogImage: ogImage || undefined,
  });

  return null;
}