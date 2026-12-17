import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MARKETING_IMAGES } from '../constants/marketingImages.js';
import { fetchPopularDishes } from '../services/api/diningApi.js';
import { getApiErrorMessage } from '../services/api/errors.js';
import { mapPopularDishesList } from '../util/mapMenuItem.js';

/**
 * Branch-scoped popular dishes (featured → rating → order count).
 * @param {{
 *   branchId?: string|number|null,
 *   category?: null|'food'|'drink'|string,
 *   limit?: number,
 *   strictBranch?: boolean,
 *   language?: string,
 * }} [options]
 */
export function usePopularDishes({
  branchId,
  category = null,
  limit = 4,
  strictBranch = true,
  language = 'en',
} = {}) {
  const scopedBranchId =
    branchId != null && branchId !== '' && branchId !== 'all' ? branchId : null;

  const queryParams = useMemo(() => {
    const params = { limit };
    if (scopedBranchId) {
      params.branch_id = scopedBranchId;
      if (strictBranch) {
        params.strict_branch = 1;
      } else {
        params.strict_branch = 0;
      }
    }
    if (category && category !== 'all') {
      params.category = category;
    }
    return params;
  }, [scopedBranchId, category, limit, strictBranch]);

  const query = useQuery({
    queryKey: ['dining', 'popular', scopedBranchId, category ?? null, limit, strictBranch],
    queryFn: () => fetchPopularDishes(queryParams),
    retry: 1,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  const dishes = useMemo(
    () =>
      mapPopularDishesList(query.data, {
        language,
        fallbackImage: MARKETING_IMAGES.dining,
      }).filter((dish) => dish.isAvailable),
    [query.data, language]
  );

  return {
    dishes,
    loading: query.isLoading,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
  };
}