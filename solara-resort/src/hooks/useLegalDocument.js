import { useQuery } from '@tanstack/react-query';
import { fetchLegalDocument } from '../services/api/legalApi.js';

/**
 * CMS-backed legal policy (privacy, terms, cancellation).
 * staleTime 0 so admin publishes are visible on the next page visit.
 */
export function useLegalDocument(slug) {
  return useQuery({
    queryKey: ['legal', slug],
    queryFn: () => fetchLegalDocument(slug),
    staleTime: 0,
    retry: 1,
    refetchOnWindowFocus: true,
  });
}