import { useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '../context/AppContext.jsx';
import { catalogKeys } from '../features/catalog/queryKeys.js';
import { queryBranchesPage } from '../features/catalog/catalogQueries.js';
import { usePaginationMeta, useBranches } from './useCatalog.js';
import {
  applySearchCriteria,
  buildBranchesSearchPath,
  buildResortsSearchPath,
  parseSearchCriteria,
  branchCatalogParamsFromCriteria,
  branchSortToApiParams,
} from '../util/searchParams.js';
import { buildBranchFilterOptions } from '../util/mapCatalog.js';
import { normalizeSanctuaryTypeParam } from '../util/sanctuaryTypes.js';

/**
 * Resolved criteria: URL wins; dates/guests fall back to booking draft on marketing pages.
 */
export function useSearchCriteria() {
  const [searchParams] = useSearchParams();
  const { bookingDraft } = useApp();

  return useMemo(() => {
    const fromUrl = parseSearchCriteria(searchParams);
    return {
      // Location filters: URL only (draft must not keep a branch after "All Locations").
      branchId: fromUrl.branchId || '',
      destination: fromUrl.destination || '',
      sanctuaryType: fromUrl.sanctuaryType || '',
      region: fromUrl.region || '',
      checkIn: fromUrl.checkIn || bookingDraft.checkIn || '',
      checkOut: fromUrl.checkOut || bookingDraft.checkOut || '',
      adults: fromUrl.adults || bookingDraft.adults || 2,
      children: fromUrl.children ?? bookingDraft.children ?? 0,
      rooms: fromUrl.rooms || bookingDraft.roomsCount || 1,
    };
  }, [searchParams, bookingDraft]);
}

export function useSearchDestinationOptions() {
  const { t } = useApp();
  const query = useQuery({
    queryKey: catalogKeys.branches({ per_page: 50, facet: 'destinations' }),
    queryFn: () => queryBranchesPage({ per_page: 50 }),
    staleTime: 5 * 60_000,
  });

  const rawBranches = query.data?.rows ?? [];

  const destinationOptions = useMemo(() => {
    return buildBranchFilterOptions(rawBranches, t('search.allDestinations', 'All Destinations')).filter(
      (opt) => opt.value !== undefined
    );
  }, [rawBranches, t]);

  const branchOptions = useMemo(() => {
    return [
      {
        value: '',
        branchId: '',
        destination: '',
        label: t('search.allDestinations', 'All Locations & Branches'),
      },
      ...rawBranches.map((b) => ({
        value: String(b.id),
        branchId: b.id,
        destination: b.city || b.destination,
        label: `${b.name} (${b.city || b.location})`,
        branch: b,
      })),
    ];
  }, [rawBranches, t]);

  return {
    destinationOptions,
    branchOptions,
    branches: rawBranches,
    loading: query.isLoading,
    error: query.isError,
  };
}

export function useSearch() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const criteria = useSearchCriteria();
  const { updateBookingDraft, bookingDraft } = useApp();
  const { destinationOptions, branchOptions, loading: destinationsLoading } = useSearchDestinationOptions();

  const persistDraft = useCallback(
    (next) => {
      updateBookingDraft({
        branchId: next.branchId ? Number(next.branchId) : null,
        checkIn: next.checkIn,
        checkOut: next.checkOut,
        adults: next.adults,
        children: next.children,
        roomsCount: next.rooms,
      });
    },
    [updateBookingDraft]
  );

  const submitSearch = useCallback(
    (partial) => {
      const clearingBranch = partial.branchId === '' || partial.branchId === null;
      const nextCriteria = {
        branchId:
          partial.branchId !== undefined && partial.branchId !== ''
            ? partial.branchId
            : clearingBranch
              ? ''
              : criteria.branchId,
        destination: clearingBranch
          ? ''
          : partial.destination !== undefined
            ? partial.destination
            : criteria.destination,
        sanctuaryType:
          partial.sanctuaryType !== undefined
            ? partial.sanctuaryType
            : clearingBranch
              ? ''
              : criteria.sanctuaryType,
        region:
          partial.region !== undefined
            ? partial.region
            : clearingBranch
              ? ''
              : criteria.region,
        checkIn: partial.checkIn ?? criteria.checkIn,
        checkOut: partial.checkOut ?? criteria.checkOut,
        adults: partial.adults ?? partial.guests ?? criteria.adults,
        children: partial.children ?? criteria.children,
        rooms: partial.rooms ?? criteria.rooms,
      };

      persistDraft(nextCriteria);

      const mergedParams = applySearchCriteria(searchParams, nextCriteria);
      const path = buildBranchesSearchPath(nextCriteria, mergedParams);

      if (
        window.location.pathname.startsWith('/facilities') ||
        window.location.pathname.startsWith('/resorts') ||
        window.location.pathname.startsWith('/branches')
      ) {
        setSearchParams(mergedParams);
      } else {
        navigate(path);
      }

      return nextCriteria;
    },
    [criteria, navigate, persistDraft, searchParams, setSearchParams]
  );

  return {
    criteria,
    destinationOptions,
    branchOptions,
    destinationsLoading,
    submitSearch,
    status: destinationsLoading ? 'loading' : 'idle',
  };
}

/** Branch listing page size (Our Resorts / BranchesPage). */
export const BRANCHES_PAGE_SIZE = 6;

/**
 * Resort / branch search results.
 */
export function useResortSearchResults({
  page,
  perPage = BRANCHES_PAGE_SIZE,
  sort,
  maxPrice,
  minRating,
}) {
  const criteria = useSearchCriteria();

  const apiParams = useMemo(() => {
    const sortParams = branchSortToApiParams(sort);
    return branchCatalogParamsFromCriteria(
      {
        branchId: criteria.branchId,
        destination: criteria.destination,
        sanctuaryType: normalizeSanctuaryTypeParam(criteria.sanctuaryType),
        maxPrice,
        minRating,
        sortBy: sortParams.sort_by,
        sortOrder: sortParams.sort_order,
      },
      { page, per_page: perPage }
    );
  }, [
    page,
    perPage,
    criteria.branchId,
    criteria.destination,
    criteria.sanctuaryType,
    sort,
    maxPrice,
    minRating,
  ]);

  const { branches, meta, loading, error, reload, isFetching, hasData, isRefetching } =
    useBranches(apiParams);
  const { total } = usePaginationMeta(meta);

  const status = useMemo(() => {
    if (error) return 'error';
    if (loading && !hasData) return 'loading';
    if (branches.length === 0 && !isFetching) return 'empty';
    if (branches.length === 0 && isFetching) return 'loading';
    return 'results';
  }, [loading, hasData, error, branches.length, isFetching]);

  return {
    criteria,
    resorts: branches,
    total,
    meta,
    status,
    loading,
    isFetching,
    hasData,
    isRefetching,
    error,
    reload,
  };
}
