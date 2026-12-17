import { useMemo } from 'react';
import { useApp } from '../../../context/AppContext.jsx';
import { usePopularDishes } from '../../../hooks/useDiningMenu.js';

export function useHomePopularDishes() {
  const { t, language } = useApp();
  const {
    dishes: popularDishes,
    loading: popularDishesLoading,
    error: popularDishesError,
  } = usePopularDishes({ language, limit: 12 });

  const dishCategories = useMemo(() => {
    const seen = new Map();
    popularDishes.forEach((dish) => {
      if (dish.category && !seen.has(dish.category)) {
        seen.set(
          dish.category,
          t(`dining.category.${dish.category}`, dish.categoryName || dish.category)
        );
      }
    });
    return [
      { id: 'all', label: t('dining.category.all', 'All') },
      ...Array.from(seen, ([id, label]) => ({ id, label })),
    ];
  }, [popularDishes, t]);

  return {
    popularDishes,
    popularDishesLoading,
    popularDishesError,
    dishCategories,
  };
}
