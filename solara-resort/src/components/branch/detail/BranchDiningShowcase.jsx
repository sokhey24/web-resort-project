import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Leaf, Sparkles, UtensilsCrossed } from 'lucide-react';
import { useApp } from '../../../context/AppContext.jsx';
import { usePopularDishes } from '../../../hooks/usePopularDishes.js';
import { formatCurrency } from '../../../util/currency.js';
import { RoomCardSkeleton } from '../../ui/Skeleton.jsx';

function resolveShowcaseConfig(branch) {
  return branch?.dining_showcase_config ?? branch?.diningShowcaseConfig ?? null;
}

function isShowcaseDisabled(branch) {
  if (branch?.dining_showcase_enabled === false) return true;
  if (branch?.diningShowcaseEnabled === false) return true;
  return false;
}

export function BranchDiningShowcase({ branch, gallery = [] }) {
  const { t, currency, language: currentLang } = useApp();
  const branchId = branch?.id;

  const defaultTab = useMemo(() => {
    const cfg = resolveShowcaseConfig(branch);
    return cfg?.default_tab === 'drink' ? 'drink' : 'food';
  }, [branch]);

  const [activeTab, setActiveTab] = useState(defaultTab);

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab, branchId]);

  const { dishes, loading } = usePopularDishes({
    branchId: branch?.id,
    category: activeTab,
    limit: 4,
    strictBranch: true,
    language: currentLang || 'en',
  });

  const hasDining =
    branch?.hasDining === true || ((branch?.diningCount ?? 0) > 0 && branch?.hasDining !== false);
  const heroImage = gallery[1] || gallery[0] || dishes[0]?.image;

  const showcaseDishes = useMemo(() => dishes.slice(0, 4), [dishes]);

  const scrollToFullMenu = useCallback((event) => {
    event?.preventDefault();
    document.getElementById('branch-dining')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  if (!branchId) return null;

  if (isShowcaseDisabled(branch)) {
    return null;
  }

  const showLimitedDining =
    (branch?.hasDining === false && !loading) ||
    (!hasDining && !loading && showcaseDishes.length === 0);
  const showEmptyTab = hasDining && !loading && showcaseDishes.length === 0;

  const tabPillClass = (tab) =>
    `px-4 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all ${
      activeTab === tab
        ? 'bg-amber-600 text-white shadow-sm'
        : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700'
    }`;

  return (
    <section id="branch-dining-showcase" className="scroll-mt-28 lg:scroll-mt-32 space-y-8">
      <div>
        <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
          {t('resorts.diningEyebrow', 'On-Site Dining')}
        </span>
        <h3 className="text-2xl font-serif font-bold text-text mt-1">
          {t('resorts.diningTitle', 'Signature Tables')}
        </h3>
        {!showLimitedDining && (
          <p className="text-xs text-muted mt-1 max-w-xl">
            {t(
              'resorts.diningSubtitle',
              "Seasonal Khmer-fusion cuisine and intimate chef's tables steps from your villa."
            )}
          </p>
        )}
      </div>

      {showLimitedDining ? (
        <div className="rounded-[var(--radius-card)] border border-border bg-surface/60 p-6 flex gap-4">
          <UtensilsCrossed className="w-6 h-6 text-gold shrink-0" />
          <p className="text-sm text-muted leading-relaxed">
            {t(
              'resorts.diningLimited',
              'In-room continental dining is available. For full culinary experiences, visit our nearby signature restaurants.'
            )}
          </p>
        </div>
      ) : (
        <>
          {heroImage && (
            <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-border aspect-[21/9]">
              <img src={heroImage} alt="" className="w-full h-full object-cover" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0a0e17]/80 via-transparent to-transparent" />
            </div>
          )}

          <div className="flex items-center gap-3 mb-6">
            <button type="button" onClick={() => setActiveTab('food')} className={tabPillClass('food')}>
              {t('dining.signatureFood', 'Signature Dishes')}
            </button>
            <button type="button" onClick={() => setActiveTab('drink')} className={tabPillClass('drink')}>
              {t('dining.signatureDrinks', 'Curated Drinks')}
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <RoomCardSkeleton />
              <RoomCardSkeleton />
            </div>
          ) : showcaseDishes.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {showcaseDishes.map((dish) => {
                const isVeg = Array.isArray(dish.dietary)
                  ? dish.dietary.some((d) => /veg/i.test(String(d)))
                  : false;
                const isChef = dish.isChefsPick || dish.isFeatured;

                return (
                  <article
                    key={dish.id}
                    className="group flex gap-4 rounded-[var(--radius-card)] border border-border bg-surface p-4 hover:border-gold/30 transition-colors"
                  >
                    <div className="relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-xl overflow-hidden bg-slate-900">
                      {dish.image ? (
                        <img
                          src={dish.image}
                          alt={dish.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <UtensilsCrossed className="w-8 h-8 text-muted" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap gap-1.5 mb-1">
                        {isVeg && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-wider text-emerald-600 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                            <Leaf className="w-3 h-3" />
                            {t('dining.vegetarian', 'Vegetarian')}
                          </span>
                        )}
                        {isChef && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-wider text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded">
                            <Sparkles className="w-3 h-3" />
                            {t('dining.chefsPick', "Chef's Special")}
                          </span>
                        )}
                      </div>
                      <h4 className="font-serif font-semibold text-text truncate">{dish.name}</h4>
                      {dish.description && (
                        <p className="text-xs text-muted mt-1 line-clamp-2">{dish.description}</p>
                      )}
                      <p className="text-sm font-semibold text-gold mt-2">
                        {formatCurrency(dish.price, currency)}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : showEmptyTab ? (
            <div className="p-8 rounded-2xl border border-border/60 bg-card text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                {t(
                  activeTab === 'drink' ? 'dining.seasonalDrinksPreparing' : 'dining.seasonalPreparing',
                  activeTab === 'drink'
                    ? 'Our bartenders are curating signature pours for this sanctuary.'
                    : 'Our culinary team is preparing seasonal signature dishes for this sanctuary.'
                )}
              </p>
              <button
                type="button"
                onClick={scrollToFullMenu}
                className="inline-flex items-center gap-2 text-xs font-semibold text-amber-600 hover:underline"
              >
                {t('dining.viewFullMenu', 'Browse Full Menu')}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={scrollToFullMenu}
              className="group inline-flex items-center gap-2 px-6 py-2.5 rounded-full border border-stone-300 bg-white/80 backdrop-blur-sm text-stone-800 hover:border-amber-600 hover:text-amber-700 hover:shadow-md transition-all duration-300 dark:border-stone-600 dark:bg-stone-900/60 dark:text-stone-100 dark:hover:border-amber-500 dark:hover:text-amber-400"
            >
              <span className="text-sm font-medium">{t('resorts.exploreFullMenu', 'Explore Full Menu')}</span>
              <span className="text-stone-400 font-normal">·</span>
              <span className="text-sm font-semibold text-stone-900 group-hover:text-amber-700 dark:text-stone-100 dark:group-hover:text-amber-400">
                {branch?.name}
              </span>
              <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-amber-600 group-hover:translate-x-1 transition-transform dark:text-stone-500" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}