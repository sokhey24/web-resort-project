import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchGuestMessages } from '../services/api/messagesApi.js';
import { getApiErrorMessage } from '../services/api/errors.js';

export function guestMessagesQueryKey(userId, category, page, perPage) {
  return ['account', 'messages', userId ?? null, category, page, perPage];
}

export function useGuestMessages({
  user,
  category = 'all',
  page = 1,
  perPage = 10,
  enabled = true,
} = {}) {
  const queryClient = useQueryClient();
  const userId = user?.id ?? user?.raw?.id ?? null;
  const canFetch = Boolean(enabled && userId);

  const query = useQuery({
    queryKey: guestMessagesQueryKey(userId, category, page, perPage),
    queryFn: () =>
      fetchGuestMessages({
        category,
        page,
        per_page: perPage,
      }),
    enabled: canFetch,
    retry: 1,
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['account', 'messages'] });
  };

  return {
    messages: Array.isArray(query.data?.data) ? query.data.data : [],
    counts: query.data?.counts ?? { all: 0, reviews: 0, requests: 0 },
    pagination: query.data?.meta ?? null,
    loading: query.isLoading,
    isFetching: query.isFetching,
    error: query.isError ? getApiErrorMessage(query.error) : null,
    reload: () => query.refetch(),
    invalidate,
  };
}