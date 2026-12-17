import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export const ProfileStore = create()(
  persist(
    (set) => ({
      profile:      null,
      access_token: null,
      permission:   [],   // flat array of permission strings e.g. ["admin.dashboard.view", ...]
      roles:        [],   // flat array of role name strings e.g. ["admin"]
      // True once the persisted session has been read from localStorage.
      // Route guards must wait for this before redirecting to /login or /403.
      isHydrated:   false,
      setHydrated:     (params = true) => set({ isHydrated: Boolean(params) }),
      setProfile:      (params) => set({ profile: params }),
      setAccessToken:  (params) => set({ access_token: params }),
      setPermission:   (params) => set({ permission: Array.isArray(params) ? params : [] }),
      setRoles:        (params) => set({ roles: Array.isArray(params) ? params : [] }),
      logout: () => set({ profile: null, access_token: null, permission: [], roles: [] }),
    }),
    {
      name:    "ResortProfileStore",
      storage: createJSONStorage(() => localStorage),
      // Never persist the hydration flag itself — it must start false on every page load.
      partialize: ({ profile, access_token, permission, roles }) => ({
        profile,
        access_token,
        permission,
        roles,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.setHydrated(true);
        } else {
          // Storage unreadable/corrupt: still unblock the guards (user will be sent to /login).
          queueMicrotask(() => ProfileStore.setState({ isHydrated: true }));
        }
      },
    }
  )
);

/** Convenience selector hook: `const hydrated = useProfileHydrated();` */
export const useProfileHydrated = () => ProfileStore((s) => s.isHydrated);
