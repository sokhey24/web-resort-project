import { useEffect } from "react";
import { useBranchStore } from "../store/useBranchStore";

/** Dispatched when the global branch switcher changes scope (see useBranchStore). */
export const BRANCH_SCOPE_CHANGED = "admin:branch-scope-changed";

/** Append branch_id query param for scoped admin API calls. */
export function withBranchScope(path, branchId) {
  if (!branchId) return path;
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}branch_id=${encodeURIComponent(branchId)}`;
}

/** Authoritative branch scope from the top navigation switcher. */
export function useActiveBranchId() {
  return useBranchStore((s) => s.selectedBranchId);
}

/** Re-run callback when global branch scope changes (id or null). */
export function useOnBranchScopeChange(callback) {
  const branchId = useBranchStore((s) => s.selectedBranchId);
  useEffect(() => {
    callback(branchId);
  }, [branchId, callback]);
}

/** Listen for branch-scope events (e.g. from legacy callers). */
export function subscribeBranchScopeChange(handler) {
  if (typeof window === "undefined") return () => {};
  const listener = (event) => handler(event?.detail?.branchId ?? null);
  window.addEventListener(BRANCH_SCOPE_CHANGED, listener);
  return () => window.removeEventListener(BRANCH_SCOPE_CHANGED, listener);
}
