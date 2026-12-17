import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { DishCard } from './DishCard.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { RoomCardSkeleton } from '../ui/Skeleton.jsx';
import { Pagination } from '../common/Pagination.jsx';
import { CatalogListLoadingPanel } from '../common/CatalogListLoading.jsx';
import { ROUTES, menuListPath } from '../../config/routes.js';
import { DINING_POPULAR_PAGE_SIZE } from '../../data/diningData.js';
import { paginateItems } from '../../util/paginateList.js';

const CATEGORY_PRESETS = [
  { id: 'preset:breakfast', keys: ['breakfast', 'morning', 'continental'] },
  { id: 'preset:mains', keys: ['main', 'course', 'grill', 'seafood', 'curry'] },
  { id: 'preset:khmer', keys: ['khmer', 'heritage', 'cambodia', 'amok', 'lok lak'] },
  { id: 'preset:beverages', keys: ['beverage', 'drink', 'dessert', 'wine', 'cocktail', 'coffee'] },
];

function textBlob(dish) {
  const parts = [
    dish.name,
    dish.description,
    dish.categoryName,
    dish.categoryLabel,
    ...(Array.isArray(dish.ingredients) ? dish.ingredients : []),
    ...(Array.isArray(dish.dietary) ? dish.dietary : []),
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function matchesCategoryPreset(dish, presetId) {
  const preset = CATEGORY_PRESETS.find((p) => p.id === presetId);
  if (!preset) return false;
  const blob = textBlob(dish);
  return preset.keys.some((k) => blob.includes(k));
}

export function PopularDishes({
  branchId,
  activeBranch,
  dishes,
  categories,
  currency,
  t,
  loading = false,
  menuEmpty = false,
  hasError = false,
  onReserve,
  onBuyNow,
  onAddToCart,
  onDishOpen,
  pageSize = DINING_POPULAR_PAGE_SIZE,
  resolveCategoryLabel,
}) {
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [vegetarianOnly, setVegetarianOnly] = useState(false);
  const [spicyOnly, setSpicyOnly] = useState(false);
  const [chefsPickOnly, setChefsPickOnly] = useState(false);
  const [page, setPage] = useState(1);

  const displayCategories = useMemo(() => {
    const apiCats = Array.isArray(categories) ? categories : [];
    if (apiCats.length > 1) return apiCats;
    const allLabel = t('dining.category.all', 'All');
    return [
      { id: 'all', label: allLabel },
      { id: 'preset:breakfast', label: t('dining.category.breakfast', 'Breakfast') },
      { id: 'preset:mains', label: t('dining.category.mains', 'Main Courses') },
      { id: 'preset:khmer', label: t('dining.category.khmer', 'Khmer Heritage') },
      { id: 'preset:beverages', label: t('dining.category.beverages', 'Beverages & Desserts') },
    ];
  }, [categories, t]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dishes.filter((d) => {
      if (activeCategory !== 'all') {
        const matches =
          activeCategory.startsWith('preset:')
            ? matchesCategoryPreset(d, activeCategory)
            : d.category === activeCategory;
        if (!matches) return false;
      }
      if (q && !textBlob(d).includes(q)) return false;
      if (vegetarianOnly) {
        const blob = textBlob(d);
        const veg =
          blob.includes('vegetarian') ||
          blob.includes('vegan') ||
          (Array.isArray(d.dietary) && d.dietary.some((x) => /vegetarian|vegan/i.test(String(x))));
        if (!veg) return false;
      }
      if (spicyOnly) {
        const blob = textBlob(d);
        if (!blob.includes('spicy') && !blob.includes('chili') && !blob.includes('chilli')) return false;
      }
      if (chefsPickOnly && !d.isChefsPick && !d.isFeatured) return false;
      return true;
    });
  }, [dishes, activeCategory, search, vegetarianOnly, spicyOnly, chefsPickOnly]);

  const branchLabel =
    activeBranch?.name ||
    (branchId === 'all' ? t('dining.allResortLocations', 'All Resort Locations') : '');

  useEffect(() => {
    setPage(1);
  }, [activeCategory, search, vegetarianOnly, spicyOnly, chefsPickOnly]);

  const pagination = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  useEffect(() => {
    if (page > pagination.totalPages) {
      setPage(pagination.totalPages);
    }
  }, [page, pagination.totalPages]);

  const visible = pagination.items;

  const goToFullMenu = () => {
    const categoryParam =
      activeCategory === 'all'
        ? undefined
        : dishes.find((d) => d.category === activeCategory)?.categoryId ?? activeCategory;
    navigate(menuListPath({ branchId, category: categoryParam }));
  };

  const goToDish = (dishId) => {
    if (onDishOpen) {
      onDishOpen(dishId);
      return;
    }
    navigate(ROUTES.menuDetail(dishId));
  };

  const categoryLabelFor = (dish) => {
    if (resolveCategoryLabel) return resolveCategoryLabel(dish);
    return dish.categoryLabel || dish.categoryName || '';
  };

  return (
    <section id="dining-menu" className="py-16 sm:py-20 scroll-mt-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {branchLabel && (
          <div className="text-center mb-6">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
              {t('dining.showingMenuFrom', 'Showing menu from')} {branchLabel}
              <span className="text-muted">
                ({filtered.length} {t('dining.dishesAvailable', 'available dishes')})
              </span>
            </span>
          </div>
        )}

        <div className="max-w-xl mx-auto mb-8 relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              'dining.searchDishesPlaceholder',
              'Search dishes, ingredients (e.g. Wagyu, Lok Lak, Wine)...'
            )}
            className="w-full pl-10 pr-4 py-3 text-sm rounded-[var(--radius-input)] border border-border bg-surface text-text placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/40"
          />
        </div>

        <div className="text-center max-w-2xl mx-auto space-y-3 mb-10">
          <h2 className="text-3xl font-serif font-bold text-text">
            {t('dining.popularDishes', 'Popular Dishes')}
          </h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed font-light">
            {t(
              'dining.popularDishesDesc',
              'Seasonal highlights from our live kitchen—filter by category to explore the way Cambodia eats.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
          {displayCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setActiveCategory(cat.id);
                setPage(1);
              }}
              className={`px-4 py-2 rounded-[var(--radius-button)] text-xs font-medium transition-colors cursor-pointer ${activeCategory === cat.id
                  ? 'bg-primary text-white font-semibold shadow-sm'
                  : 'bg-surface border border-border text-text-secondary hover:text-text hover:bg-surface-hover'
                }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mb-10">
          {[
            { key: 'veg', active: vegetarianOnly, onToggle: () => setVegetarianOnly((v) => !v), label: t('dining.filterVegetarian', 'Vegetarian') },
            { key: 'spicy', active: spicyOnly, onToggle: () => setSpicyOnly((v) => !v), label: t('dining.filterSpicy', 'Spicy') },
            { key: 'chef', active: chefsPickOnly, onToggle: () => setChefsPickOnly((v) => !v), label: t('dining.filterChef', 'Chef Signature') },
          ].map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onToggle}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                chip.active
                  ? 'bg-gold/15 border-gold text-gold'
                  : 'bg-surface border-border text-text-secondary hover:border-gold/40'
              }`}
            >
              {chip.key === 'veg' && '🌱 '}
              {chip.key === 'spicy' && '🌶️ '}
              {chip.key === 'chef' && '⭐ '}
              {chip.label}
            </button>
          ))}
        </div>

        {loading ? (
          <CatalogListLoadingPanel
            message={t('common.loadingMenu')}
            className="min-h-[min(40vh,20rem)]"
          />
        ) : hasError ? null : menuEmpty ? (
          <EmptyState
            title={t('dining.menuEmptyTitle', 'Menu coming soon')}
            description={t(
              'dining.menuEmptyDesc',
              'Our culinary team is finalizing the menu. Check back shortly for seasonal dishes and chef specials.'
            )}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            title={t('dining.categoryEmptyTitle', 'No dishes in this category')}
            description={t('dining.categoryEmptyDesc', 'Try another category or view the full menu.')}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {visible.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                currency={currency}
                categoryLabel={categoryLabelFor(dish)}
                viewLabel={t('dining.viewDish', 'View')}
                addToCartLabel={t('dining.addToCart', 'Add to Cart')}
                onView={() => goToDish(dish.id)}
                onAddToCart={
                  onAddToCart ? () => onAddToCart(dish) : undefined
                }
                onBuyNow={
                  !onAddToCart && onBuyNow
                    ? () => onBuyNow(dish.id)
                    : onReserve
                      ? () => onReserve()
                      : undefined
                }
              />
            ))}
          </div>
        )}

        {pagination.showPagination && (
          <Pagination
            className="mt-10"
            page={pagination.page}
            totalPages={pagination.totalPages}
            onPageChange={setPage}
          />
        )}

        {filtered.length > pageSize && (
          <div className="text-center mt-10">
            <Button variant="outline" size="md" onClick={goToFullMenu}>
              {t('dining.viewFullMenu', 'View Full Menu')}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
