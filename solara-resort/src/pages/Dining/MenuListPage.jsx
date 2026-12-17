import { Navigate, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { DINING_PAGE_IMAGES } from '../../constants/diningPageImages.js';
import { resolveActivityImage } from '../../util/media.js';

/** Legacy `/dining/menu` — forwards to unified `/dining` with query params intact. */
export function MenuListPage() {
  const location = useLocation();
  const { t } = useApp();

  useDocumentMeta({
    title: t('dining.heroTitle', 'Dining & Lounges Collection'),
    description: t(
      'dining.pageSubtitle',
      'Savor wild Andaman seafood, royal court recipes, and hand-foraged botanical cocktails.'
    ),
    canonicalPath: `${location.pathname}${location.search}`,
    ogImage: resolveActivityImage(DINING_PAGE_IMAGES.hero) || undefined,
  });

  return <Navigate to={`/dining${location.search}`} replace />;
}

export function MenuListRedirect() {
  return <MenuListPage />;
}