import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PopularDishes } from '../../../components/dining/PopularDishes.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { RevealOnScroll } from '../../../components/motion/RevealOnScroll.jsx';
import { ROUTES } from '../../../config/routes.js';
import { DINING_POPULAR_PAGE_SIZE } from '../../../data/diningData.js';
import { useApp } from '../../../context/AppContext.jsx';
import { useHomeCms } from '../context/HomeCmsContext.jsx';
import { useHomePopularDishes } from '../hooks/useHomePopularDishes.js';
import { useHomeDiningCartContext } from '../context/HomeDiningCartContext.jsx';
import { HomeActivitiesMarquee } from './HomeActivitiesMarquee.jsx';

export function HomeDiningExperienceSection() {
  const navigate = useNavigate();
  const { currency, t } = useApp();
  const { activities, diningVenues } = useHomeCms();
  const {
    popularDishes,
    popularDishesLoading,
    popularDishesError,
    dishCategories,
  } = useHomePopularDishes();
  const { handleDiningAddToCart } = useHomeDiningCartContext();

  return (
    <RevealOnScroll as="section" className="bg-surface/50 border-t border-border">
      {!popularDishesError && (
        <PopularDishes
          dishes={popularDishes}
          categories={dishCategories}
          currency={currency}
          t={t}
          loading={popularDishesLoading}
          menuEmpty={!popularDishesLoading && popularDishes.length === 0}
          pageSize={DINING_POPULAR_PAGE_SIZE}
          onAddToCart={handleDiningAddToCart}
        />
      )}

      <HomeActivitiesMarquee activities={activities} />

      {diningVenues.length > 0 && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4 pt-4 border-t border-border">
            <div>
              <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block mb-2">
                {t('home.diningTag', 'Epicurean Artistry')}
              </span>
              <h2 className="text-3xl sm:text-4xl font-serif font-bold text-text tracking-tight">
                {t('home.diningVenuesTitle', 'Our Restaurants & Lounges')}
              </h2>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(ROUTES.dining)}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              {t('home.exploreDining', 'Explore Menus & Tables')}
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {diningVenues.map((venue) => (
              <div
                key={venue.id}
                className="group bg-surface border border-border hover:border-gold/40 rounded-[var(--radius-card)] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-slate-900">
                  <img
                    src={venue.image}
                    alt={venue.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                  />
                  <div className="absolute top-3 left-3 bg-slate-950/80 backdrop-blur-md text-[10px] uppercase tracking-wider text-gold-light px-2.5 py-1 rounded">
                    {venue.cuisine}
                  </div>
                </div>
                <div className="p-5 flex flex-col justify-between flex-1">
                  <div>
                    <h3 className="text-base font-serif font-semibold text-text group-hover:text-gold transition-colors mb-1.5">
                      {venue.name}
                    </h3>
                    <p className="text-[11px] text-muted line-clamp-2 leading-relaxed mb-3">
                      {venue.description}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-border flex items-center justify-between text-[11px]">
                    <span className="text-muted">{venue.hours}</span>
                    <span className="font-semibold text-gold">{venue.priceLevel}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </RevealOnScroll>
  );
}
