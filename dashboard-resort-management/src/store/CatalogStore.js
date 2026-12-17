import { create } from "zustand";
import { request } from "../util/request";
import { asList } from "../util/asList";

export {
  withBranchScope,
  useActiveBranchId,
  useOnBranchScopeChange,
  BRANCH_SCOPE_CHANGED,
} from "../util/withBranchScope";

const CACHE_TTL_MS = 5 * 60 * 1000;
const ROOM_TYPES_QUERY = "admin/room-types?per_page=200";
const BRANCHES_QUERY = "admin/branches?per_page=200";

const initialState = {
  resorts: [],
  branches: [],
  roomTypes: [],
  facilities: [],
  loading: false,
  loadedAt: null,
  error: null,
};

async function fetchList(url) {
  const res = await request(url, "get");
  if (res?.errors) {
    return { ok: false, message: res.errors.message ?? "Request failed.", rows: [] };
  }
  return { ok: true, rows: asList(res) };
}

let inflightFetch = null;
let queuedForcedFetch = null;

async function loadCatalogIntoStore(set) {
  set({ loading: true, error: null });

  const [resortsRes, branchesRes, typesRes, facilitiesRes] = await Promise.all([
    fetchList("admin/resorts"),
    fetchList(BRANCHES_QUERY),
    fetchList(ROOM_TYPES_QUERY),
    fetchList("admin/facilities"),
  ]);

  const errors = [resortsRes, branchesRes, typesRes, facilitiesRes]
    .filter((r) => !r.ok)
    .map((r) => r.message);

  set({
    resorts: resortsRes.rows,
    branches: branchesRes.rows,
    roomTypes: typesRes.rows,
    facilities: facilitiesRes.rows,
    loading: false,
    loadedAt: Date.now(),
    error: errors.length ? errors.join(" ") : null,
  });

  try {
    const { useBranchStore } = await import("./useBranchStore");
    useBranchStore.getState().setBranches(branchesRes.rows);
  } catch {
    // ignore
  }
}

function runCatalogFetch(set) {
  inflightFetch = loadCatalogIntoStore(set)
    .catch((err) => {
      set({ loading: false, loadedAt: null, error: err?.message ?? "Failed to load catalog." });
    })
    .finally(() => {
      inflightFetch = null;
    });
  return inflightFetch;
}

export const useCatalogStore = create((set, get) => ({
  ...initialState,

  reset: () => set({ ...initialState }),

  /** @deprecated Branch scope lives in useBranchStore — kept for callers not yet migrated. */
  initBranchScopeFromProfile: (profile, canViewAllBranches) => {
    import("./useBranchStore").then(({ useBranchStore }) => {
      useBranchStore.getState().initBranchScope(profile, canViewAllBranches);
    });
  },

  /** @deprecated Use useBranchStore.setSelectedBranchId */
  setSelectedBranchId: (branchId) => {
    import("./useBranchStore").then(({ useBranchStore }) => {
      useBranchStore.getState().setSelectedBranchId(branchId);
    });
  },

  /**
   * Load resorts / branches / room types / facilities.
   * - `force = true` always hits the network (ignores CACHE_TTL_MS). If a load is already
   *   in flight it is queued behind it, so a mutation can never be dropped in favour of a stale response.
   * - `force = false` reuses fresh cache and joins any in-flight load.
   */
  fetchCatalog: (force = false) => {
    if (inflightFetch) {
      if (!force) return inflightFetch;
      if (!queuedForcedFetch) {
        queuedForcedFetch = inflightFetch
          .catch(() => {})
          .then(() => {
            queuedForcedFetch = null;
            return runCatalogFetch(set);
          });
      }
      return queuedForcedFetch;
    }

    if (!force) {
      const { loadedAt } = get();
      if (loadedAt && Date.now() - loadedAt < CACHE_TTL_MS) return Promise.resolve();
    }

    return runCatalogFetch(set);
  },
  refreshResorts: async () => {
    const res = await fetchList("admin/resorts");
    if (res.ok) set({ resorts: res.rows });
  },

  refreshBranches: async () => {
    const res = await fetchList(BRANCHES_QUERY);
    if (res.ok) {
      set({ branches: res.rows });
      try {
        const { useBranchStore } = await import("./useBranchStore");
        useBranchStore.getState().setBranches(res.rows);
      } catch {
        // ignore
      }
    }
  },

  refreshRoomTypes: async () => {
    const res = await fetchList(ROOM_TYPES_QUERY);
    if (res.ok) set({ roomTypes: res.rows });
  },

  refreshFacilities: async () => {
    const res = await fetchList("admin/facilities");
    if (res.ok) set({ facilities: res.rows });
  },

  /** Mark cached catalog data stale so the next fetchCatalog() reloads it. */
  invalidateCatalog: () => set({ loadedAt: null }),

  /** @deprecated Use invalidateCatalog */
  invalidate: () => set({ loadedAt: null }),
}));

/**
 * Call after any successful POST / PUT / DELETE that changes catalog entities
 * (branches, room types, facilities, ...). Marks the cache stale and reloads it in the
 * background so dropdowns on the next page are already fresh — no F5 needed.
 */
export function refreshCatalogAfterMutation() {
  const store = useCatalogStore.getState();
  store.invalidateCatalog();
  return store.fetchCatalog(true);
}