import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../../config/routes.js';
import { useApp } from '../../../context/AppContext.jsx';
import { useDiningMenu } from '../../../hooks/useDiningMenu.js';
import { useDiningCart } from '../../../pages/Dining/useDiningCart.js';
import { paginateItems } from '../../../util/paginateList.js';
import { DishCard } from '../../dining/DishCard.jsx';
import { EmptyState } from '../../ui/EmptyState.jsx';
import { ListPagination } from '../../ui/ListPagination.jsx';
import { RoomCardSkeleton } from '../../ui/Skeleton.jsx';
import { CatalogListLoadingPanel } from '../../common/CatalogListLoading.jsx';

const PAGE_SIZE = 12;

const DIETARY_OPTIONS = [
  { id: 'all', labelKey: 'dining.filterAll', fallback: 'All', icon: null },
  { id: 'vegetarian', labelKey: 'dining.filterVegetarian', fallback: 'Vegetarian', icon: '🌱' },
  { id: 'spicy', labelKey: 'dining.filterSpicy', fallback: 'Spicy', icon: '🌶️' },
  {
    id: 'signature',
    labelKey: 'dining.filterChef',
    fallback: "Chef's Signature",
    icon: '⭐',
  },
];

function dishSearchBlob(dish) {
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

function isVegetarianDish(dish) {
  if (dish.is_vegetarian === true || dish.isVegetarian === true) return true;
  const blob = dishSearchBlob(dish);
  if (blob.includes('vegetarian') || blob.includes('vegan')) return true;
  return Array.isArray(dish.dietary) && dish.dietary.some((x) => /vegetarian|vegan/i.test(String(x)));
}

function isSpicyDish(dish) {
  if (dish.is_spicy === true || dish.isSpicy === true) return true;
  const level = Number(dish.spice_level ?? dish.spiceLevel ?? 0);
  if (level > 0) return true;
  const blob = dishSearchBlob(dish);
  return blob.includes('spicy') || blob.includes('chili') || blob.includes('chilli');
}

function isSignatureDish(dish) {
  return Boolean(
    dish.is_signature ||
      dish.isSignature ||
      dish.isChefSpecial ||
      dish.isChefsPick ||
      dish.is_featured ||
      dish.isFeatured
  );
}

export function BranchDiningMenuSection({ branch }) {
  const navigate = useNavigate();
  const { t, currency, language, addToast } = useApp();
  const { addToCart } = useDiningCart();

  const branchId = branch?.id;
  const branchName = branch?.name || '';

  const {
    categories: foodCategories,
    menuItems,
    loading,
  } = useDiningMenu({
    branchId: branch?.id,
    strictBranch: true,
  });

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDietary, setSelectedDietary] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);

  const activeDishes = useMemo(() => {
    return menuItems.filter(
      (d) => d.isAvailable !== false && String(d.branchId) === String(branch?.id)
    );
  }, [menuItems, branch?.id]);

  const visibleCategories = useMemo(() => {
    return foodCategories.filter((cat) => {
      const count = activeDishes.filter((d) => String(d.categoryId) === String(cat.id)).length;
      return count > 0;
    });
  }, [foodCategories, activeDishes]);

  const categoryCounts = useMemo(() => {
    const counts = {};
    for (const dish of activeDishes) {
      const id = String(dish.categoryId ?? dish.category ?? '');
      if (!id) continue;
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [activeDishes]);

  const filteredDishes = useMemo(() => {
    return activeDishes.filter((dish) => {
      if (
        selectedCategory !== 'all' &&
        String(dish.categoryId ?? dish.category) !== String(selectedCategory)
      ) {
        return false;
      }

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const name = (dish.name || '').toLowerCase();
        const desc = (dish.description || '').toLowerCase();
        if (!name.includes(query) && !desc.includes(query)) return false;
      }

      if (selectedDietary === 'vegetarian' && !isVegetarianDish(dish)) return false;
      if (selectedDietary === 'spicy' && !isSpicyDish(dish)) return false;
      if (selectedDietary === 'signature' && !isSignatureDish(dish)) return false;

      return true;
    });
  }, [activeDishes, selectedCategory, searchQuery, selectedDietary]);

  const menuPagination = useMemo(
    () => paginateItems(filteredDishes, currentPage, PAGE_SIZE),
    [filteredDishes, currentPage]
  );

  const pagedDishes = menuPagination.items;

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, searchQuery, selectedDietary]);

  useEffect(() => {
    if (currentPage > menuPagination.totalPages) {
      setCurrentPage(menuPagination.totalPages);
    }
  }, [currentPage, menuPagination.totalPages]);

  const resolveCategoryLabel = useCallback(
    (dish) => dish.categoryLabel || dish.categoryName || '',
    []
  );

  const handleAddToCart = useCallback(
    (dish) => {
      const added = addToCart(dish);
      if (added) {
        addToast?.(t('dining.addedToCart', 'Added to your order'), 'success', 1500);
      }
    },
    [addToCart, addToast, t]
  );

  const handleViewDish = useCallback(
    (dish) => {
      if (!branchId) return;
      navigate(`${ROUTES.menuDetail(dish.id)}?branch_id=${branchId}`);
    },
    [branchId, navigate]
  );

  const handleCategorySelect = useCallback((catId) => {
    setSelectedCategory(catId === 'all' ? 'all' : String(catId));
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelectedCategory('all');
    setSearchQuery('');
    setSelectedDietary('all');
  }, []);

  const handlePageChange = useCallback((page) => {
    setCurrentPage(page);
    const target = document.getElementById('branch-dining');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  if (!branchId) return null;

  const menuEmpty = !loading && activeDishes.length === 0;
  const filterEmpty = !loading && filteredDishes.length === 0 && activeDishes.length > 0;

  const showingLabel =
    language === 'km'
      ? branchName
        ? `កំពុងបង្ហាញ ${menuPagination.startIndex}–${menuPagination.endIndex} នៃ ${menuPagination.total} ម៉ឺនុយ នៅ ${branchName}`
        : `កំពុងបង្ហាញ ${menuPagination.startIndex}–${menuPagination.endIndex} នៃ ${menuPagination.total} ម៉ឺនុយ`
      : branchName
        ? `Showing ${menuPagination.startIndex}–${menuPagination.endIndex} of ${menuPagination.total} dishes available at ${branchName}`
        : `Showing ${menuPagination.startIndex}–${menuPagination.endIndex} of ${menuPagination.total} dishes`;

  return (
    <section id="branch-dining" className="scroll-mt-24 py-12 space-y-8">
      <div>
        <span className="text-xs uppercase tracking-[0.2em] text-amber-500 font-medium block">
          {t('resorts.diningEyebrow', 'On-Site Dining')}
        </span>
        <h3 className="text-2xl sm:text-3xl font-serif font-bold text-foreground mt-2">
          {t('resorts.diningFullMenuTitle', 'Signature Tables & Full Menu')}
        </h3>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          {t(
            'resorts.diningFullMenuSubtitle',
            'Authentic culinary selections crafted fresh daily at this sanctuary.'
          )}
        </p>
      </div>

      {!menuEmpty && (
        <div className="space-y-6">
          <div className="max-w-xl relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none"
              aria-hidden
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'dining.searchDishesPlaceholderShort',
                'Search dishes, ingredients...'
              )}
              aria-label={t('dining.searchDishes', 'Search dishes')}
              className="w-full pl-10 pr-10 py-3 text-sm rounded-[var(--radius-input)] border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40"
            />
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={t('common.clear', 'Clear')}
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            ) : null}
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={t('dining.filterByDietary', 'Filter by dietary preference')}
          >
            {DIETARY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedDietary(opt.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                  selectedDietary === opt.id
                    ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-400'
                    : 'bg-card border-border/80 text-foreground hover:border-amber-500/40'
                }`}
              >
                {opt.icon ? `${opt.icon} ` : ''}
                {t(opt.labelKey, opt.fallback)}
              </button>
            ))}
          </div>

          <div
            className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-border"
            role="tablist"
            aria-label={t('dining.filterByCategory', 'Filter by category')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => handleCategorySelect('all')}
              className={`shrink-0 px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                  : 'bg-card border border-border/80 text-foreground hover:border-amber-500/40'
              }`}
            >
              {t('dining.allDishes', 'All Dishes')} ({activeDishes.length})
            </button>
            {visibleCategories.map((cat) => {
              const id = String(cat.id);
              const count = categoryCounts[id] ?? 0;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === id}
                  onClick={() => handleCategorySelect(id)}
                  className={`shrink-0 px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    selectedCategory === id
                      ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                      : 'bg-card border border-border/80 text-foreground hover:border-amber-500/40'
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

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
      ) : filterEmpty ? (
        <EmptyState
          title={t('dining.categoryEmptyTitle', 'No dishes in this category')}
          description={t('dining.categoryEmptyDesc', 'Try another category or view the full menu.')}
          actionText={t('dining.resetFilters', 'Reset filters')}
          onAction={handleResetFilters}
        />
      ) : (
        <>
          {menuPagination.total > 0 ? (
            <p className="text-xs text-muted-foreground text-center tabular-nums">{showingLabel}</p>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {pagedDishes.map((dish) => (
              <DishCard
                key={dish.id}
                dish={dish}
                currency={currency}
                categoryLabel={resolveCategoryLabel(dish)}
                viewLabel={t('dining.viewDish', 'View')}
                addToCartLabel={t('dining.addToCart', 'Add to Cart')}
                onView={() => handleViewDish(dish)}
                onAddToCart={() => handleAddToCart(dish)}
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
        </>
      )}
    </section>
  );
}