import { create } from "zustand";
import { resolveDashboardCustomText } from "../context/dashboardTranslationRuntime";

/** Maps i18n dot paths used in the app to API translation keys. */
export const I18N_TO_UI_KEY = {
  "nav.dashboard": "sidebar.dashboard",
  "nav.resortDashboard": "sidebar.dashboard",
  "nav.rooms": "sidebar.rooms",
  "nav.allBookings": "sidebar.bookings",
  "nav.bookingManagement": "sidebar.bookings",
  "nav.restaurant": "sidebar.restaurant",
  "nav.billing": "sidebar.restaurant",
  "nav.reports": "sidebar.reports",
  "nav.settings": "sidebar.settings",
  "nav.userManagement": "sidebar.staff",
  "nav.staffAndEmployees": "sidebar.staff",
  "nav.generalSettings": "sidebar.settings",
};

function flattenGrouped(grouped) {
  const map = {};
  if (!grouped || typeof grouped !== "object") return map;
  Object.values(grouped).forEach((items) => {
    if (!Array.isArray(items)) return;
    items.forEach((row) => {
      if (row?.key) map[row.key] = row;
    });
  });
  return map;
}

export const useDashboardUiTranslationStore = create((set, get) => ({
  loaded: false,
  loading: false,
  revision: 0,
  byKey: {},

  applyGrouped: (grouped) => {
    set((state) => ({
      byKey: flattenGrouped(grouped),
      loaded: true,
      loading: false,
      revision: state.revision + 1,
    }));
  },

  resolveOverride: (lang, path) => {
    const { byKey } = get();
    const uiKey = I18N_TO_UI_KEY[path] || path;
    const custom = resolveDashboardCustomText(byKey, lang, uiKey, "");
    return custom || null;
  },
}));