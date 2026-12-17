import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../services/api/errors.js';
import { catalogKeys } from '../features/catalog/queryKeys.js';
import {
  queryBranchDetail,
  queryBranchRooms,
  queryBranchesPage,
  queryGalleryPhotos,
  queryResortDetailBundle,
  queryResortsPage,
  queryRoomDetail,
  queryRoomsPage,
  queryRoomTypes,
} from '../features/catalog/catalogQueries.js';

function stableParams(params) {
  return params ?? {};
}

export function useResorts(params, { enabled = true } = {}) {
  const normalized = stableParams(params);
  const query = useQuery({
    queryKey: catalogKeys.resorts(normalized),
    queryFn: () => queryResortsPage(normalized),
    enabled,
  });

  const resorts = query.data?.rows ?? [];
  const meta = query.data?.meta ?? null;

  return {
    resorts,
    meta,
    loading: query.isLoading,
    isFetching: query.isFetching,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
  };
}

export function useBranches(params, { enabled = true } = {}) {
  const normalized = stableParams(params);
  const query = useQuery({
    queryKey: catalogKeys.branches(normalized),
    queryFn: () => queryBranchesPage(normalized),
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });

  return {
    branches: query.data?.rows ?? [],
    meta: query.data?.meta ?? null,
    loading: query.isLoading,
    isFetching: query.isFetching,
    hasData: query.data != null,
    isRefetching: query.isFetching && !query.isPending,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
  };
}

export function useBranchDetail(branchId, stayParams = {}) {
  const id = branchId ? String(branchId) : '';
  const normalizedStay = stableParams(stayParams);

  const branchQuery = useQuery({
    queryKey: catalogKeys.branch(id),
    queryFn: () => queryBranchDetail(id),
    enabled: Boolean(id),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // A missing branch will not appear on retry; only retry transient failures.
    retry: (failureCount, error) => error?.response?.status !== 404 && failureCount < 1,
  });

  const roomsQuery = useQuery({
    queryKey: catalogKeys.branchRooms(id, normalizedStay),
    queryFn: () => queryBranchRooms(id, normalizedStay),
    enabled: Boolean(id),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => error?.response?.status !== 404 && failureCount < 1,
  });

  const branchError = branchQuery.isError ? getApiErrorMessage(branchQuery.error) : null;
  const branch =
    branchQuery.data && !branchQuery.data._isPlaceholder ? branchQuery.data : null;
  const branchErrorStatus = branchQuery.isError
    ? (branchQuery.error?.response?.status ?? null)
    : !id
      ? 404
      : null;

  const roomsError = roomsQuery.isError ? getApiErrorMessage(roomsQuery.error) : null;
  const roomsErrorStatus = roomsQuery.isError
    ? (roomsQuery.error?.response?.status ?? null)
    : null;

  /** First fetch only (React Query v5 `isLoading`); background refetch does not flip true. */
  const branchInitialLoading = Boolean(id) && branchQuery.isLoading;
  const roomsInitialLoading =
    Boolean(id) && branchQuery.isSuccess && !branchQuery.isError && roomsQuery.isLoading;

  const isFacilityCriticalLoading =
    Boolean(id) &&
    !branchQuery.isError &&
    !(branchQuery.isSuccess && roomsQuery.isError) &&
    (branchInitialLoading || roomsInitialLoading);

  const isFacilityReady =
    Boolean(id) &&
    branchQuery.isSuccess &&
    roomsQuery.isSuccess &&
    branch != null;

  const branchLoading = branchInitialLoading;
  const branchFetching = branchQuery.isFetching;
  const roomsRefetching = roomsQuery.isFetching && !roomsQuery.isLoading;

  return {
    branch,
    branchLoading,
    branchFetching,
    branchError: branchError || (!id ? 'Branch not found.' : null),
    branchErrorStatus,
    refetchBranch: branchQuery.refetch,
    resort: branch,
    rooms: roomsQuery.isSuccess ? (roomsQuery.data ?? []) : [],
    roomsError,
    roomsErrorStatus,
    refetchRooms: roomsQuery.refetch,
    isFacilityCriticalLoading,
    isFacilityReady,
    loading: branchLoading,
    roomsLoading: roomsRefetching,
    error: branchError || (!id ? 'Branch not found.' : null),
    reload: () => Promise.all([branchQuery.refetch(), roomsQuery.refetch()]),
  };
}

export function useResortDetail(resortId) {
  const id = resortId ? String(resortId) : '';
  const query = useQuery({
    queryKey: catalogKeys.resort(id),
    queryFn: () => queryResortDetailBundle(id),
    enabled: Boolean(id),
  });

  return {
    resort: query.data?.resort ?? null,
    rooms: query.data?.rooms ?? [],
    loading: query.isLoading,
    error: query.isError
      ? getApiErrorMessage(query.error)
      : !id
        ? 'Resort not found.'
        : null,
    reload: () => query.refetch(),
  };
}

/**
 * Paginated room catalogue (`GET customer/rooms`).
 *
 * React Query v5: `loading` is the first fetch for this param key (`isPending && isFetching`).
 * Filter/sort/page changes use a new key — previous page rows stay visible until the new request settles.
 */
export function useRoomsList(params, { enabled = true } = {}) {
  const normalized = stableParams(params);
  const query = useQuery({
    queryKey: catalogKeys.rooms(normalized),
    queryFn: ({ signal }) => queryRoomsPage(normalized, { signal }),
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });

  return {
    rooms: query.data?.rows ?? [],
    meta: query.data?.meta ?? null,
    /** First fetch for this query key only; background refetch does not set true. */
    loading: query.isLoading,
    isPending: query.isPending,
    isFetching: query.isFetching,
    /** In-flight fetch while this key already has settled data (e.g. manual reload, stale refetch). */
    isRefetching: query.isFetching && !query.isPending,
    hasData: query.data != null,
    isPlaceholderData: query.isPlaceholderData,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
  };
}

export function useRoomTypes(params = { per_page: 50 }) {
  const normalized = stableParams(params);
  const query = useQuery({
    queryKey: catalogKeys.roomTypes(normalized),
    queryFn: () => queryRoomTypes(normalized),
  });

  return {
    roomTypes: query.data ?? [],
    loading: query.isLoading,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
  };
}

export function useGalleryPhotos({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: catalogKeys.gallery(),
    queryFn: queryGalleryPhotos,
    enabled,
  });

  return {
    photos: query.data ?? [],
    loading: query.isLoading,
    isFetching: query.isFetching,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
  };
}

export function useRoomDetail(roomId) {
  const id = roomId ? String(roomId) : '';
  const query = useQuery({
    queryKey: catalogKeys.room(id),
    queryFn: ({ signal }) => queryRoomDetail(id, { signal }),
    enabled: Boolean(id),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => error?.response?.status !== 404 && failureCount < 1,
  });

  const room = query.data ?? null;
  const missingRoomPayload = Boolean(id) && query.isSuccess && room == null;
  const errorStatus = query.isError
    ? (query.error?.response?.status ?? null)
    : !id || missingRoomPayload
      ? 404
      : null;

  const roomMatchesId =
    Boolean(id) && room != null && String(room.id) === String(id);

  return {
    room,
    /** Initial fetch only; background refetch does not set true (React Query v5 `isLoading`). */
    loading: Boolean(id) && query.isLoading,
    isFetching: Boolean(id) && query.isFetching,
    isSuccess: query.isSuccess,
    roomMatchesId,
    isRoomReady: roomMatchesId,
    error: query.isError
      ? getApiErrorMessage(query.error)
      : !id || missingRoomPayload
        ? 'Room not found.'
        : null,
    errorStatus,
    reload: () => query.refetch(),
    refetchRoom: () => query.refetch(),
  };
}

/** Laravel paginator helpers */
export function usePaginationMeta(meta) {
  return useMemo(() => {
    if (!meta) {
      return { page: 1, lastPage: 1, total: 0, perPage: 50 };
    }
    return {
      page: meta.current_page ?? 1,
      lastPage: meta.last_page ?? 1,
      total: meta.total ?? 0,
      perPage: meta.per_page ?? 50,
    };
  }, [meta]);
}
