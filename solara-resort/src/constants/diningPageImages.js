import wokBeefChili from '../assets/images/dining/wok_beef_chili.png';
import thaiRedCurry from '../assets/images/dining/thai_red_curry.png';
import goldenHerbSoup from '../assets/images/dining/golden_herb_soup.png';
import savoryCongee from '../assets/images/dining/savory_congee.png';
import latteArt from '../assets/images/dining/latte_art.png';
import tropicalBlueCocktail from '../assets/images/dining/tropical_blue_cocktail.png';

/** Hero + gallery + dish card photos used on `/dining`. */
export const DINING_PAGE_IMAGES = {
  hero: thaiRedCurry,
  wokBeefChili,
  thaiRedCurry,
  goldenHerbSoup,
  savoryCongee,
  latteArt,
  tropicalBlueCocktail,
};

/** Maps menu dish ids to resort dining photography. */
export const DINING_DISH_IMAGE_BY_ID = {
  'dish-amok': savoryCongee,
  'dish-lok-lak': wokBeefChili,
  'dish-pad-thai': thaiRedCurry,
  'dish-ramen': goldenHerbSoup,
  'dish-steak': wokBeefChili,
  'dish-pasta': goldenHerbSoup,
  'dish-crab': thaiRedCurry,
  'dish-ceviche': tropicalBlueCocktail,
  'dish-negroni': tropicalBlueCocktail,
  'dish-mango-shake': latteArt,
  'dish-mango-sticky': savoryCongee,
  'dish-chocolate': latteArt,
};

export function resolveDishImage(dishId, fallback) {
  return DINING_DISH_IMAGE_BY_ID[dishId] ?? fallback;
}

export function withDiningPhoto(dish) {
  return {
    ...dish,
    image: resolveDishImage(dish.id, dish.image),
  };
}

export const DINING_SPACE_GALLERY = [
  {
    id: 'space-pavilion',
    title: 'Oceanfront Pavilion',
    src: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=1200&q=80',
    layout: 'feature',
    alt: 'Open-air teak dining pavilion overlooking tropical gardens and ocean breeze',
  },
  {
    id: 'space-terrace',
    title: 'Sunset Teak Terrace',
    src: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
    layout: 'wide',
    alt: 'Teak wood dining terrace framed by tropical palms and ambient sunset lighting',
  },
  {
    id: 'space-candlelight',
    title: 'Candlelit Salon Table',
    src: 'https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&w=600&q=80',
    layout: 'square',
    alt: 'Intimate candlelit dining table with elegant linen and warm glassware',
  },
  {
    id: 'space-garden',
    title: 'Verdant Courtyard',
    src: 'https://images.unsplash.com/photo-1525610553991-2bede1a236e2?auto=format&fit=crop&w=600&q=80',
    layout: 'square',
    alt: 'Lush tropical garden pathway connecting dining pavilions',
  },
  {
    id: 'space-lounge',
    title: 'Ocean Breeze Lounge',
    src: 'https://images.unsplash.com/photo-1578474846511-04ba529f0b88?auto=format&fit=crop&w=800&q=80',
    layout: 'wide',
    alt: 'Relaxed open lounge area with soft ambient lanterns and ocean breeze',
  },
  {
    id: 'space-architecture',
    title: 'Colonial Pillars & Lanterns',
    src: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
    layout: 'wide',
    alt: 'Architectural teak pillars and high vaulted ceilings illuminated by warm evening lamps',
  },
];
