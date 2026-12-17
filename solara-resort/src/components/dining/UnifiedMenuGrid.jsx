import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DishCard } from './DishCard.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { RoomCardSkeleton } from '../ui/Skeleton.jsx';
import { ListPagination } from '../ui/ListPagination.jsx';
import { paginateItems } from '../../util/paginateList.js';
import { CatalogListLoadingPanel } from '../common/CatalogListLoading.jsx';

export const UNIFIED_MENU_ITEMS_PER_PAGE = 12;

const DIETARY_OPTIONS = [
  { id: 'all', labelKey: 'dining.filterAll', fallback: 'All', icon: null },
  { id: 'vegetarian', labelKey: 'dining.filterVegetarian', fallback: 'Vegetarian', icon: '🌱' },
  { id: 'spicy', labelKey: 'dining.filterSpicy', fallback: 'Spicy', icon: '🌶️' },
  { id: 'signature', labelKey: 'dining.filterChef', fallback: 'Chef Specials', icon: '⭐' },
];

export function UnifiedMenuGrid({
  branchId,
  activeBranch,
  categories,
  activeCategory,
  onCategoryChange,
  searchQuery,
  onSearchChange,
  activeDietary,
  onDietaryChange,
  dishes,
  currency,
  language,
  t,
  loading,
  menuEmpty,
  onAddToCart,
  onViewDish,
  resolveCategoryLabel,
  onResetFilters,
}) {
  const [currentPage, setCurrentPage] = useState(1);

  const filteredDishes = useMemo(
    () => (Array.isArray(dishes) ? dishes : []),
    [dishes]
  );

  const menuPagination = useMemo(
    () => paginateItems(filteredDishes, currentPage, UNIFIED_MENU_ITEMS_PER_PAGE),
    [filteredDishes, currentPage]
  );

  const pagedDishes = menuPagination.items;
  const filteredCount = filteredDishes.length;

  useEffect(() => {
    setCurrentPage(1);
  }, [activeCategory, searchQuery, activeDietary, branchId]);

  useEffect(() => {
    if (currentPage > menuPagination.totalPages) {
      setCurrentPage(menuPagination.totalPages);
    }
  }, [currentPage, menuPagination.totalPages]);

  const handlePageChange = useCallback((page) => {
    setCurrentPage(page);
    window.requestAnimationFrame(() => {
      const target = document.getElementById('menu-section');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const branchLabel =
    activeBranch?.name ||
    (branchId === 'all' ? t('dining.allResortLocations', 'All Resort Locations') : '');

  const categoryLabelFor = (dish) => {
    if (resolveCategoryLabel) return resolveCategoryLabel(dish);
    const cat = categories.find((c) => c.id === String(dish.category));
    return cat?.label || dish.categoryLabel || dish.categoryName || '';
  };

  return (
    <section id="menu-section" className="py-16 sm:py-20 scroll-mt-28 border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {branchLabel && (
          <div className="text-center mb-6">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
              {t('dining.showingMenuFrom', 'Showing menu from')} {branchLabel}
              <span className="text-muted">
                ({filteredCount} {t('dining.dishesAvailable', 'available dishes')})
              </span>
            </span>
          </div>
        )}

        <div className="max-w-xl mx-auto mb-6 relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none"
            aria-hidden
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t(
              'dining.searchDishesPlaceholder',
              'Search dishes, ingredients (e.g. Wagyu, Lok Lak, Wine)...'
            )}
            className="w-full pl-10 pr-4 py-3 text-sm rounded-[var(--radius-input)] border border-border bg-surface text-text placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/40"
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
          {DIETARY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onDietaryChange(opt.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                activeDietary === opt.id
                  ? 'bg-gold/15 border-gold text-gold'
                  : 'bg-surface border-border text-text-secondary hover:border-gold/40'
              }`}
            >
              {opt.icon ? `${opt.icon} ` : ''}
              {t(opt.labelKey, opt.fallback)}
            </button>
          ))}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2 mb-10 scrollbar-thin scrollbar-thumb-border">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.id)}
              className={`shrink-0 px-4 py-2 rounded-[var(--radius-button)] text-xs font-medium transition-colors cursor-pointer ${
                activeCategory === cat.id
                  ? 'bg-primary text-white font-semibold shadow-sm'
                  : 'bg-surface border border-border text-text-secondary hover:text-text hover:bg-surface-hover'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="text-center max-w-2xl mx-auto space-y-3 mb-10">
          <h2 className="text-3xl font-serif font-bold text-text">
            {t('dining.fullMenuTitle', 'Full Menu')}
          </h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed font-light">
            {t(
              'dining.fullMenuDesc',
              'Browse every dish across our restaurants—filter by cuisine, then open a plate for ingredients and chef notes.'
            )}
          </p>
        </div>

        {loading ? (
          <CatalogListLoadingPanel
            message={t('common.loadingMenu')}
            className="min-h-[min(45vh,22rem)]"
          />
        ) : menuEmpty ? (
          <EmptyState
            title={t('dining.menuEmptyTitle', 'Menu coming soon')}
            description={t(
              'dining.menuEmptyDesc',
              'Our culinary team is finalizing the menu. Check back shortly for seasonal dishes and chef specials.'
            )}
          />
        ) : filteredDishes.length === 0 ? (
          <EmptyState
            title={t('dining.categoryEmptyTitle', 'No dishes in this category')}
            description={t('dining.categoryEmptyDesc', 'Try another category or view the full menu.')}
            actionText={t('dining.resetFilters', 'Reset filters')}
            onAction={onResetFilters}
          />
        ) : (
          <div id="unified-menu-grid" className="scroll-mt-28">
            {menuPagination.total > 0 ? (
              <p className="text-xs text-muted text-center mb-6 tabular-nums">
                {language === 'km'
                  ? `កំពុងបង្ហាញ ${menuPagination.startIndex}–${menuPagination.endIndex} នៃ ${menuPagination.total} ម៉ឺនុយ`
                  : `Showing ${menuPagination.startIndex}–${menuPagination.endIndex} of ${menuPagination.total} dishes`}
              </p>
            ) : null}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
              {pagedDishes.map((dish) => (
                <DishCard
                  key={dish.id}
                  dish={dish}
                  currency={currency}
                  categoryLabel={categoryLabelFor(dish)}
                  showBranchBadge={branchId === 'all'}
                  viewLabel={t('dining.viewDish', 'View')}
                  addToCartLabel={t('dining.addToCart', 'Add to Cart')}
                  onView={() => onViewDish(dish)}
                  onAddToCart={() => onAddToCart(dish)}
                />
              ))}
            </div>
            {menuPagination.showPagination ? (
              <div className="mt-10 flex justify-center">
                <ListPagination
                  className="w-full max-w-3xl"
                  page={menuPagination.page}
                  totalPages={menuPagination.totalPages}
                  total={menuPagination.total}
                  startIndex={menuPagination.startIndex}
                  endIndex={menuPagination.endIndex}
                  language={language}
                  onPageChange={handlePageChange}
                />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
