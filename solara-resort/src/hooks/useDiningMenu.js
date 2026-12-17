import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchFoodCategories, fetchMenuItem, fetchMenuItems } from '../services/api/diningApi.js';
import { getApiErrorMessage } from '../services/api/errors.js';
import { mapFoodCategoriesList, mapMenuItemFromApi, mapMenuItemsList } from '../util/mapMenuItem.js';

function branchMenuQueryParams(scopedBranchId, strictBranch) {
  if (!scopedBranchId) return {};
  const params = { branch_id: scopedBranchId };
  if (strictBranch) {
    params.strict_branch = '1';
  } else {
    params.strict_branch = '0';
  }
  return params;
}

export function useDiningMenu({ branchId, strictBranch = false, enabled = true } = {}) {
  const scopedBranchId =
    branchId != null && branchId !== '' && branchId !== 'all' ? String(branchId) : null;

  const branchParams = useMemo(
    () => branchMenuQueryParams(scopedBranchId, strictBranch),
    [scopedBranchId, strictBranch]
  );

  const categoriesQuery = useQuery({
    queryKey: ['dining', 'food-categories', scopedBranchId, strictBranch],
    queryFn: async () =>
      mapFoodCategoriesList(await fetchFoodCategories(branchParams)),
    enabled,
    retry: 1,
    staleTime: 60_000,
  });

  const menuQuery = useQuery({
    queryKey: ['dining', 'menu-items', scopedBranchId, strictBranch],
    queryFn: async () => mapMenuItemsList(await fetchMenuItems(branchParams)),
    enabled,
    retry: 1,
    staleTime: 60_000,
  });

  const loading =
    enabled && (categoriesQuery.isLoading || menuQuery.isLoading);
  const error =
    categoriesQuery.isError || menuQuery.isError
      ? getApiErrorMessage(categoriesQuery.error || menuQuery.error)
      : null;

  return {
    categories: categoriesQuery.data ?? [],
    menuItems: menuQuery.data ?? [],
    loading,
    error,
    reload: () => {
      categoriesQuery.refetch();
      menuQuery.refetch();
    },
  };
}

export { usePopularDishes } from './usePopularDishes.js';

export function useMenuItem(menuItemId, { enabled = true } = {}) {
  const id = menuItemId ? String(menuItemId) : '';
  const query = useQuery({
    queryKey: ['dining', 'menu-item', id],
    queryFn: async () => mapMenuItemFromApi(await fetchMenuItem(id)),
    enabled: Boolean(id) && enabled,
    retry: 1,
    staleTime: 60_000,
  });

  const notFound = Boolean(id) && query.isError && query.error?.response?.status === 404;

  return {
    dish: query.data ?? null,
    loading: query.isLoading,
    error: query.isError && !notFound ? getApiErrorMessage(query.error) : null,
    notFound: !id || notFound,
    reload: () => query.refetch(),
  };
}
