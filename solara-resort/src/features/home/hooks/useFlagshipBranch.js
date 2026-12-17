import { useMemo } from 'react';
import { useBranchDetail } from '../../../hooks/useCatalog.js';

export function useFlagshipBranch(catalogBranches, branchesLoading) {
  const flagshipCandidate = useMemo(() => {
    if (!catalogBranches.length) return null;
    const featured = catalogBranches.find(
      (b) => b.raw?.featured || b.raw?.is_flagship || b.badge === 'Featured'
    );
    return featured ?? catalogBranches[0];
  }, [catalogBranches]);

  const {
    resort: flagshipDetail,
    rooms: flagshipRooms,
    loading: flagshipDetailLoading,
    error: flagshipDetailError,
    reload: reloadFlagshipDetail,
  } = useBranchDetail(flagshipCandidate?.id);

  const flagshipBranch = flagshipDetail ?? flagshipCandidate;
  const flagshipLoading =
    branchesLoading || (Boolean(flagshipCandidate?.id) && flagshipDetailLoading);

  return {
    flagshipBranch,
    flagshipRooms,
    flagshipLoading,
    flagshipDetailError,
    reloadFlagshipDetail,
  };
}
