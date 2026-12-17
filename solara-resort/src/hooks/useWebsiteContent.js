import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchWebsiteContent } from '../services/api/contentApi.js';
import { getApiErrorMessage } from '../services/api/errors.js';
import { selectMarketingLists } from '../util/marketingContent.js';
import { parseNavigationMainMenuRows } from '../util/navMenu.js';

export const WEBSITE_CONTENT_QUERY_KEY = ['website-content'];

const EMPTY_GROUPED = Object.freeze({});

/** Shared by every caller and by the bootstrap prefetch in `main.jsx`, so all of them reuse one request. */
export const websiteContentQueryOptions = {
  queryKey: WEBSITE_CONTENT_QUERY_KEY,
  queryFn: async () => {
    const data = await fetchWebsiteContent();
    const payload = data?.data ?? data;
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  },
  staleTime: 5 * 60_000,
  gcTime: 30 * 60_000,
  retry: 1,
  refetchOnWindowFocus: false,
};

/**
 * @param {string} [section] — e.g. `'navigation'` to expose section slice + parsed main_menu rows
 */
export function useWebsiteContent(section) {
  const query = useQuery(websiteContentQueryOptions);

  const grouped = query.data ?? EMPTY_GROUPED;
  const lists = useMemo(() => selectMarketingLists(grouped), [grouped]);
  const navigationMainMenu = useMemo(() => parseNavigationMainMenuRows(grouped), [grouped]);

  const { refetch } = query;
  const reload = useCallback(() => refetch(), [refetch]);

  const error = query.isError
    ? getApiErrorMessage(query.error, 'Unable to load website content.')
    : null;

  return {
    grouped,
    content: grouped,
    ...lists,
    /** Until the first response settles; background refetches never flip this back to true. */
    loading: query.isPending,
    /** Any request in flight, including a Retry after an error. */
    fetching: query.isFetching,
    error,
    reload,
    /** Alias for pages that destructure lists explicitly */
    dining: lists.diningVenues,
    navigation: grouped?.navigation,
    navigationMainMenu,
    sectionData: section ? grouped?.[section] : undefined,
    mainMenu: section === 'navigation' ? navigationMainMenu : grouped?.navigation?.main_menu,
  };
}
