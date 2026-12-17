import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchDishReviewEligibility,
  fetchDishReviews,
  fetchMyDishReview,
} from '../services/api/reviewsApi.js';
import { getApiErrorMessage } from '../services/api/errors.js';
import { mapDishReviewFromApi, parseDishReviewsPage } from '../util/mapDishReview.js';

export function dishReviewListKey(dishId, page, perPage) {
  return ['dining', 'dish-reviews', String(dishId), page, perPage];
}

function normalizeMineRows(payload) {
  if (payload == null) return [];
  const data = payload.data !== undefined ? payload.data : payload;
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') return [data];
  return [];
}

function normalizeExistingReviewRows(payload) {
  if (!payload || typeof payload !== 'object') return [];
  const list = payload.existing_reviews;
  if (Array.isArray(list)) {
    return list.map((row) => row?.data ?? row).filter(Boolean);
  }
  const single = payload.existing_review;
  if (single) return [single?.data ?? single];
  return [];
}

export function useDishReviews(dishId, options = {}) {
  const { user = null, page = 1, perPage = 10, enabled = true, language = 'en', t = null } =
    options;
  const queryClient = useQueryClient();
  const dishKey = dishId != null && dishId !== '' ? String(dishId) : '';
  const canFetch = enabled && Boolean(dishKey);
  const isAuthenticated = Boolean(user);

  const publicQuery = useQuery({
    queryKey: dishReviewListKey(dishKey, page, perPage),
    queryFn: async () => {
      const payload = await fetchDishReviews(dishKey, { page, per_page: perPage });
      return parseDishReviewsPage(payload);
    },
    enabled: canFetch,
    retry: 1,
    staleTime: 30_000,
    refetchOnMount: 'always',
  });

  const mineQuery = useQuery({
    queryKey: ['dining', 'dish-review-mine', dishKey],
    queryFn: async () => {
      const payload = await fetchMyDishReview(dishKey);
      return normalizeMineRows(payload);
    },
    enabled: canFetch && isAuthenticated,
    retry: 1,
    staleTime: 15_000,
  });

  const eligibilityQuery = useQuery({
    queryKey: ['dining', 'dish-review-eligibility', dishKey],
    queryFn: async () => fetchDishReviewEligibility(dishKey),
    enabled: canFetch && isAuthenticated,
    retry: 1,
    staleTime: 15_000,
  });

  const mapOpts = useMemo(() => ({ language, t }), [language, t]);

  const reviews = useMemo(() => {
    const rows = publicQuery.data?.rows ?? [];
    return rows.map((row) => mapDishReviewFromApi(row, mapOpts)).filter(Boolean);
  }, [publicQuery.data?.rows, mapOpts]);

  const myReviewsRaw = useMemo(() => {
    const fromMine = mineQuery.data ?? [];
    if (fromMine.length > 0) return fromMine;
    return normalizeExistingReviewRows(eligibilityQuery.data);
  }, [mineQuery.data, eligibilityQuery.data]);

  const myReviews = useMemo(
    () => myReviewsRaw.map((row) => mapDishReviewFromApi(row, mapOpts)).filter(Boolean),
    [myReviewsRaw, mapOpts]
  );

  const myReview = myReviews[0] ?? null;

  const eligibility = useMemo(() => {
    const payload = eligibilityQuery.data;
    if (!payload || typeof payload !== 'object') return null;
    return {
      can_review: Boolean(payload.can_review),
      already_reviewed: Boolean(payload.already_reviewed),
      has_verified_order: Boolean(payload.has_verified_order),
      next_food_order_id: payload.next_food_order_id ?? null,
    };
  }, [eligibilityQuery.data]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['dining', 'dish-reviews', dishKey] });
    queryClient.invalidateQueries({ queryKey: ['dining', 'dish-review-mine', dishKey] });
    queryClient.invalidateQueries({ queryKey: ['dining', 'dish-review-eligibility', dishKey] });
  };

  const reload = () => {
    publicQuery.refetch();
    if (isAuthenticated) {
      mineQuery.refetch();
      eligibilityQuery.refetch();
    }
  };

  const publicError = publicQuery.isError ? getApiErrorMessage(publicQuery.error) : null;
  const authError =
    isAuthenticated && (mineQuery.isError || eligibilityQuery.isError)
      ? getApiErrorMessage(mineQuery.error || eligibilityQuery.error)
      : null;

  return {
    reviews,
    summary: publicQuery.data?.summary ?? null,
    distribution: publicQuery.data?.distribution ?? null,
    pagination: publicQuery.data?.pagination ?? null,
    myReviews,
    myReview,
    eligibility,
    loading:
      publicQuery.isLoading ||
      (isAuthenticated && (mineQuery.isLoading || eligibilityQuery.isLoading)),
    isFetching: publicQuery.isFetching,
    error: publicError || authError,
    reload,
    invalidate,
  };
}