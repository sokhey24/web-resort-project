import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../config/routes.js';
import { paginateItems } from '../../util/paginateList.js';
import { ListPagination } from '../../components/ui/ListPagination.jsx';
import { DishCard } from '../../components/dining/DishCard.jsx';

export const DEFAULT_PAGE_SIZE = 8;

function dishCategoryKey(dish) {
  if (!dish) return '';
  return String(dish.categoryId ?? dish.category ?? '');
}

/**
 * Same-category dishes only (by default), excluding current dish and unavailable items.
 * Returns `null` when strict mode finds no same-category peers (hide section).
 */
export function getRelatedFoodItems(
  currentDish,
  allDishes,
  { strictCategoryOnly = true, maxItems } = {}
) {
  if (!currentDish || !allDishes?.length) return [];

  const currentId = String(currentDish.id);
  const currentCategory = dishCategoryKey(currentDish);

  const isEligible = (item) =>
    item.isAvailable !== false && String(item.id) !== currentId;

  const isSameCategory = (item) => dishCategoryKey(item) === currentCategory;

  const sameCategory = allDishes.filter((item) => isEligible(item) && isSameCategory(item));

  if (sameCategory.length === 0) {
    if (strictCategoryOnly) return null;
    const other = allDishes.filter((item) => isEligible(item) && !isSameCategory(item));
    if (other.length === 0) return null;
    const list = maxItems != null ? other.slice(0, maxItems) : other;
    return list;
  }

  let result = sameCategory;
  if (!strictCategoryOnly) {
    const other = allDishes.filter((item) => isEligible(item) && !isSameCategory(item));
    result = [...sameCategory, ...other];
  }

  if (maxItems != null) {
    result = result.slice(0, maxItems);
  }

  return result;
}

export function FoodRelated({
  currentDish,
  dishes,
  currency,
  t,
  language = 'en',
  pageSize = DEFAULT_PAGE_SIZE,
  maxItems,
  strictCategoryOnly = true,
  branchIdForBrowse,
  onSelectDish,
  onBuyNow,
  onAddToCart,
  viewLabel,
  buyNowLabel,
  addToCartLabel,
}) {
  const [page, setPage] = useState(1);

  const related = useMemo(() => {
    const items = getRelatedFoodItems(currentDish, dishes, {
      strictCategoryOnly,
      maxItems,
    });
    return items ?? [];
  }, [currentDish, dishes, strictCategoryOnly, maxItems]);

  const sameCategoryCount = related.length;

  useEffect(() => {
    setPage(1);
  }, [currentDish?.id]);

  const pagination = useMemo(
    () => paginateItems(related, page, pageSize),
    [related, page, pageSize]
  );

  useEffect(() => {
    if (page > pagination.totalPages) {
      setPage(Math.max(1, pagination.totalPages));
    }
  }, [page, pagination.totalPages]);

  const handlePageChange = useCallback((nextPage) => {
    setPage(nextPage);
    window.requestAnimationFrame(() => {
      document.getElementById('food-related-heading')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, []);

  const browseCategoryHref = useMemo(() => {
    const categoryId = currentDish?.categoryId ?? currentDish?.category;
    if (categoryId == null || categoryId === '') return null;
    const params = new URLSearchParams();
    if (branchIdForBrowse) {
      params.set('branch_id', String(branchIdForBrowse));
    }
    params.set('category', String(categoryId));
    return `${ROUTES.dining}?${params.toString()}`;
  }, [currentDish?.categoryId, currentDish?.category, branchIdForBrowse]);

  if (!currentDish || related.length === 0) {
    return null;
  }

  const title = t('dining.moreFromCategory', 'More from this category');
  const visible = pagination.items;
  const showBrowseLink =
    Boolean(browseCategoryHref) && sameCategoryCount > visible.length;

  const rangeLabel = t(
    'dining.relatedShowingRange',
    'Showing {start}–{end} of {total} related dishes'
  )
    .replace('{start}', String(pagination.startIndex))
    .replace('{end}', String(pagination.endIndex))
    .replace('{total}', String(pagination.total));

  const showBranchBadge = branchIdForBrowse === 'all';

  return (
    <section
      className="mt-16 sm:mt-20 border-t border-border pt-12 scroll-mt-28"
      aria-labelledby="food-related-heading"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-end gap-2 sm:gap-4">
          <h2 id="food-related-heading" className="text-xl sm:text-2xl font-serif font-bold text-text">
            {title}
          </h2>
          {showBrowseLink ? (
            <Link
              to={browseCategoryHref}
              className="text-xs font-medium text-primary hover:text-gold transition-colors underline-offset-2 hover:underline"
            >
              {t('dining.browseCategoryOnMenu', 'Browse all')}
            </Link>
          ) : null}
        </div>
        {pagination.total > 0 ? (
          <p className="text-xs text-muted tabular-nums">{rangeLabel}</p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {visible.map((item) => (
          <DishCard
            key={item.id}
            dish={item}
            currency={currency}
            categoryLabel={item.categoryLabel || item.categoryName}
            showBranchBadge={showBranchBadge}
            viewLabel={viewLabel ?? t('dining.viewDish', 'View')}
            addToCartLabel={addToCartLabel ?? t('dining.addToCart', 'Add to Cart')}
            buyNowLabel={buyNowLabel ?? t('dining.buyNow', 'Buy Now')}
            onView={() => onSelectDish?.(item.id)}
            onAddToCart={() => (onAddToCart ? onAddToCart(item) : onBuyNow?.(item.id))}
          />
        ))}
      </div>

      {pagination.showPagination ? (
        <div className="mt-10 flex justify-center">
          <ListPagination
            className="w-full max-w-3xl"
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            language={language}
            onPageChange={handlePageChange}
          />
        </div>
      ) : null}
    </section>
  );
}