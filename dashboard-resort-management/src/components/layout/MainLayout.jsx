import { useEffect, useState, useMemo } from "react";
import { Layout, Menu, Modal, ConfigProvider, Breadcrumb } from "antd";
import { Outlet, useNavigate, useLocation, Link } from "react-router-dom";
import { buildRouteBreadcrumbs } from "./routeBreadcrumbs";
import {
  MdDashboard, MdCalendarMonth, MdPeople,
  MdRestaurantMenu, MdAccountBalance, MdSettings,
  MdWarningAmber,
  MdOutlineBedroomParent, MdBarChart,
  MdAddHomeWork, MdInventory2,
} from "react-icons/md";
import { ProfileStore } from "../../store/ProfileStore";
import { clearAuth, getToken } from "../../util/auth";
import { useBranchStore } from "../../store/useBranchStore";
import { useCatalogStore } from "../../store/CatalogStore";
import {
  DashboardTranslationProvider,
  useDashboardTranslation,
} from "../../context/DashboardTranslationContext";
import { useNotificationStore } from "../../store/NotificationStore";
import { useTranslation } from "../../i18n";
import { antdKhmerLocale } from "../../i18n/antdKhmerLocale";
import { useBrandingStore } from "../../store/useBrandingStore";
import ResortLogo from "../brand/ResortLogo";
import useRole, { ROLES } from "../../util/useRole";
import usePermission from "../../util/usePermission";
import { hasGlobalBranchAccess } from "../../util/branchScope";
import { getPanelRoleLabel } from "../../util/panelRoleLabel";
import { DarkModeContext } from "../../util/DarkModeContext";
import { FaHome } from "react-icons/fa";
import { BsShopWindow } from "react-icons/bs";
import { Navbar } from "./Navbar";
import NotificationPanel from "./NotificationPanel";
import { getAntdTheme, SIDER_BG } from "../../theme/antdTheme";
import { applyHtmlDarkClass } from "../../theme/syncDarkClass";
import useIdleTimer from "../../hooks/useIdleTimer";
import { isAuthenticated } from "../../util/auth";

const { Sider, Content } = Layout;

function item(label, key, icon, children) {
  return { key, icon, children, label };
}

// Permission-driven menu builder — single brand multi-branch architecture
function buildMenu(dt, t, can, isAdmin, canViewReports, canViewDashboard, role) {
  const menu = [];
  const canManageCoupons = () => can("admin.resorts.view") || can("resort.dashboard.view");
  const m = (uiKey, i18nKey, fallback) => dt(uiKey, t(i18nKey, fallback));

  const isOperationalManager =
    role === ROLES.RESORT || role === ROLES.RESTAURANT;

  if (canViewDashboard() && !isOperationalManager) {
    menu.push(item(m("sidebar.dashboard", "nav.dashboard", "Dashboard"), "/dashboard", <MdDashboard size={14} />));
  }
  // Resort section
  if (can("resort.dashboard.view")) {
    menu.push(item(m("sidebar.dashboard", "nav.resortDashboard", "Resort Dashboard"), "/resort/dashboard", <MdDashboard size={14} />));
  }

  if (isAdmin) {
    const Manager_system = [
      item(t("nav.manageRestaurant", "Manage Restaurant"), "/manager/restaurant"),
      item(t("nav.manageResort", "Manage Resort"), "manager-resort", undefined, [
        item(t("nav.cmsEditor", "CMS Editor"), "/manager/resort?tab=website"),
        item(t("nav.sanctuaryBranches", "Sanctuary Branches"), "/manager/resort?tab=branch"),
        item(t("nav.brandProfile", "Brand Profile"), "/manager/resort?tab=brand"),
      ]),
      item(
        t("nav.solaraActivities", "Activities Catalog (Schedules & Rates)"),
        "/manager/solara-activities"
      ),
    ];
    if (canManageCoupons()) {
      Manager_system.push(item(t("nav.coupons", "Coupons & Vouchers"), "/manager/coupons"));
    }
    menu.push(item(t("nav.managerSystem", "Manager System"), "manager", <MdAddHomeWork size={14} />, Manager_system));
  } else if (canManageCoupons()) {
    menu.push(item(t("nav.coupons", "Coupons & Vouchers"), "/manager/coupons", <MdInventory2 size={14} />));
  }

  // User Management group
  const userMgmt = [];
  if (can("admin.users.view")) {
    userMgmt.push(item(t("nav.staffAndEmployees", "Staff & Employees"), "/user_management/employees"));
  }
  if (can("admin.roles.view"))       userMgmt.push(item(t("nav.roles", "Role Management"),     "/user_management/role"));
  if (can("admin.permissions.view")) userMgmt.push(item(t("nav.permissions", "Permission Management"),"/user_management/permission"));
  if (can("admin.activity_logs.view") || can("admin.activity_logs")) {
    userMgmt.push(item("Audit Logs / កំណត់ហេតុសវនកម្ម", "/user_management/audit-logs"));
  }
  if (userMgmt.length) {
    menu.push(item(m("sidebar.staff", "nav.userManagement", "User Management"), "user_management", <MdPeople size={14} />, userMgmt));
  }

  if (can("resort.guests.view") || can("resort.guests.activity_log.view")) {
    menu.push(item(t("nav.userGuests", "User Guests"), "/resort/guests", <MdPeople size={14} />));
  }
  if (can("resort.guests.view")) {
    menu.push(item(t("nav.guestInbox", "Guest Inbox"), "/resort/guest-inbox", <MdPeople size={14} />));
  }

  // Resort sub-groups
  const roomItems = [];
  if (can("resort.rooms.view") || can("admin.resorts.view") || isAdmin) {
    roomItems.push(item(m("sidebar.rooms", "nav.rooms", "Rooms & Suites"), "/room/list"));
    roomItems.push(item(t("nav.roomTypes", "Room Types"), "/room/types"));
    roomItems.push(item(t("nav.roomStatus", "Room Status"), "/room/status"));
    roomItems.push(item(t("nav.occupancyRate", "Occupancy Rate"), "/room/occupancy"));
    roomItems.push(item(t("nav.customerReviews", "Customer Reviews"), "/room/reviews"));
  }
  if (roomItems.length) {
    menu.push(item(m("rooms.title", "nav.roomManagement", "Room Management"), "room", <MdOutlineBedroomParent size={14} />, roomItems));
  }

  const bookingItems = [];
  if (can("resort.bookings.view"))    bookingItems.push(item(t("nav.allBookings", "All Bookings"),     "/booking/bookings"));
  if (can("resort.bookings.view"))    bookingItems.push(item("Room Calendar / ប្រតិទិនបន្ទប់", "/resort/room-calendar"));
  if (can("resort.bookings.view"))    bookingItems.push(item(t("nav.pendingBooking", "Pending Booking"),  "/booking/pending"));
  if (can("resort.checkin.manage"))   bookingItems.push(item(t("nav.checkinToday", "Check-in"),   "/booking/checkin"));
  if (can("resort.checkout.manage"))  bookingItems.push(item(t("nav.checkoutToday", "Check-out"),  "/booking/checkout"));
  if (bookingItems.length) {
    menu.push(item(m("sidebar.bookings", "nav.bookingManagement", "Booking Management"), "booking", <MdCalendarMonth size={14} />, bookingItems));
  }

  if (can("resort.payments.view") || can("payments.view") || can("admin.reports.view")) {
    menu.push(item(t("nav.payment", "Payment"), "/resort/payments", <MdAccountBalance size={14} />));
  }
  if (can("resort.invoices.view") || can("admin.reports.view") || can("payments.view")) {
    menu.push(item(t("nav.invoices", "Invoices"), "/resort/invoices", <MdAccountBalance size={14} />));
  }

  const resortInfoItems = [];
  if (can("admin.resorts.view") || can("resort.dashboard.view")) {
    resortInfoItems.push(item(t("nav.brandOverview", "Brand Overview"),  "/resort/inform"));
    resortInfoItems.push(item(t("nav.gallery", "Gallery"),      "/resort/gallery"));
  }
  if (can("resort.branches.view"))    resortInfoItems.push(item(t("nav.branchManagement", "Branches Management"), "/resort/branch"));
  if (can("resort.facilities.view"))  resortInfoItems.push(item(t("nav.facilities", "Facilities"),  "/resort/facilities"));
  if (resortInfoItems.length) menu.push(item(t("nav.resort", "Resort"), "resort", <FaHome size={14} />, resortInfoItems));

  // Restaurant section
  if (can("restaurant.dashboard.view")) {
    menu.push(item(t("nav.restaurantDashboard", "Restaurant Dashboard"), "/restaurant/dashboard", <MdDashboard size={14} />));
  }
  if (can("restaurant.staff.view")) {
    menu.push(item(t("nav.restaurantStaff", "Restaurant Staff"), "/restaurant/staff", <MdPeople size={14} />));
  }

  const restaurantItems = [];
  if (can("restaurant.menu.view"))          restaurantItems.push(item(t("nav.menu", "Menu"),              "/restaurant/menu"));
  if (can("restaurant.categories.view"))    restaurantItems.push(item(t("nav.foodCategory", "Categories Menu"),     "/restaurant/category"));
  if (can("restaurant.tables.view"))        restaurantItems.push(item(t("nav.tableReservation", "Table Reservation"), "/restaurant/table"));
  if (can("restaurant.orders.view"))        restaurantItems.push(item(t("nav.foodOrder", "Food Order"),        "/restaurant/order"));
  if (can("restaurant.billing.view"))       restaurantItems.push(item(t("nav.billing", "Billing"),           "/restaurant/billing"));
  if (can("admin.restaurant.view") || can("restaurant.dashboard.view") || can("admin.resorts.view")) {
    restaurantItems.push(item(t("nav.dishReviews", "Dish Reviews"), "/restaurant/reviews"));
  }
  if (can("restaurant.billing.view") || can("restaurant.payments.view") || can("payments.view")) {
      restaurantItems.push(item(t("nav.payment", "Payment"), "/restaurant/payments"));
  }
  if (restaurantItems.length) {
    menu.push(item(m("sidebar.restaurant", "nav.restaurant", "Restaurant"), "restaurant", <BsShopWindow size={14} />, restaurantItems));
  }

  // Reports / Logs
  if (canViewReports()) {
    menu.push(item(m("sidebar.reports", "nav.reports", "Reports / របាយការណ៍"), "/reports", <MdBarChart size={14} />));
  }

  // Settings (always visible for authenticated users)
  const settingsItems = [
    item(t("nav.profileAccount", "Profile Account"), "/profile"),
  ];
  if (isAdmin || can("admin.resorts.view")) {
    settingsItems.push(item(t("nav.resortBrandProfile", "Resort Brand Profile"), "/settings/brand-profile"));
  }
  if (can("admin.settings.view") || can("settings.update") || can("admin.settings.manage")) {
    settingsItems.push(item(t("nav.legalPolicies", "Legal & Policies"), "/settings/legal-policies"));
  }
  settingsItems.push(item(t("nav.generalSettings", "General Settings"), "/settings/general_settings"));
  settingsItems.push(item(t("nav.notificationSettings", "Notification Settings"), "/settings/notification"));

  menu.push(item(m("sidebar.settings", "nav.settings", "Settings"), "settings", <MdSettings size={14} />, settingsItems));

  return menu;
}

function MainLayoutShell() {
  const { t: dt } = useDashboardTranslation();
  const { t, language } = useTranslation();
  const { profile, roles, logout } = ProfileStore();
  const { role, isAdmin, roles: roleSlugs } = useRole();
  const { can, canViewReports, canViewDashboard } = usePermission();
  const navigate  = useNavigate();
  const location  = useLocation();
  const notifications = useNotificationStore((s) => s.notifications);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const fetchPreferences = useNotificationStore((s) => s.fetchPreferences);
  const clearAll = useNotificationStore((s) => s.clearAll);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const initBranchScope = useBranchStore((s) => s.initBranchScope);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const resortName = useBrandingStore((s) => s.resortName);
  const logoUrl = useBrandingStore((s) => s.logoUrl);
  const refreshBranding = useBrandingStore((s) => s.refreshBranding);
  const [notifSearch,       setNotifSearch]       = useState("");
  const [notifActionFilter, setNotifActionFilter] = useState("all");
  const [notifOpen, setNotifOpen] = useState(false);

  const [collapsed, setCollapsed] = useState(false);
  const [siderBroken, setSiderBroken] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (
    typeof navigator !== "undefined" ? navigator.onLine : true
  ));
  const [darkMode,  setDarkMode]  = useState(() => {
    const saved = localStorage.getItem("rms-theme");
    if (saved === "dark") return true;
    if (saved === "light") return false;
    if (saved === "auto") return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
    return false;
  });

  useEffect(() => {
    const applyTheme = (theme) => {
      if (theme === "dark") setDarkMode(true);
      else if (theme === "light") setDarkMode(false);
      else if (theme === "auto") {
        setDarkMode(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false);
      }
    };
    const onTheme = (e) => applyTheme(e.detail);
    window.addEventListener("rms-theme-change", onTheme);
    return () => window.removeEventListener("rms-theme-change", onTheme);
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    applyHtmlDarkClass(darkMode);
  }, [darkMode]);
  const [openKeys,  setOpenKeys]  = useState([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useIdleTimer({ enabled: Boolean(profile) && isAuthenticated() });

  useEffect(() => {
    refreshBranding();
  }, [refreshBranding]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    if (!profile) navigate("/login");
  }, [profile, navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (profile) {
      useCatalogStore.getState().fetchCatalog();
      initBranchScope(profile, hasGlobalBranchAccess(profile, roles));
    }
  }, [profile, roles, initBranchScope]);

  useEffect(() => {
    const onSessionExpired = () => {
      useCatalogStore.getState().reset();
    };
    window.addEventListener("admin:session-expired", onSessionExpired);
    return () => window.removeEventListener("admin:session-expired", onSessionExpired);
  }, []);

  useEffect(() => {
    if (profile && getToken()) fetchPreferences();
  }, [profile, fetchPreferences]);

  useEffect(() => {
    if (!profile) return;

    const triggerNotificationFetch = () => {
      const token = getToken();
      if (document.visibilityState === "visible" && token) {
        fetchNotifications({ silent: true, skipChime: true }).catch((err) => {
          if (err?.response?.status !== 401) {
            console.debug("Notification refresh failed:", err);
          }
        });
      }
    };

    triggerNotificationFetch();

    const intervalId = window.setInterval(triggerNotificationFetch, 60_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerNotificationFetch();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [profile, fetchNotifications]);

  useEffect(() => {
    if (
      location.pathname.startsWith("/manager/resort") ||
      location.pathname === "/manager/website"
    ) {
      setOpenKeys((prev) => {
        const merged = new Set(prev);
        merged.add("manager");
        merged.add("manager-resort");
        return [...merged];
      });
    }
  }, [location.pathname]);

  if (!profile) return null;

  const handleLogout = () => {
    Modal.confirm({
      title: t("nav.logout", "Logout"),
      icon: <MdWarningAmber size={14} color="#faad14" />,
      content: t("messages.logoutConfirm", "Do you want to logout?"),
      okText: t("button.confirm", "Confirm"),
      cancelText: dt("common.cancel", t("button.cancel", "Cancel")),
      onOk() {
        useCatalogStore.getState().reset();
        logout();
        clearAuth();
        navigate("/login");
      },
    });
  };

  const notifPanel = (
    <NotificationPanel
      darkMode={darkMode}
      notifications={notifications}
      unreadCount={unreadCount}
      markAllRead={markAllRead}
      clearAll={clearAll}
      search={notifSearch}
      onSearchChange={setNotifSearch}
      actionFilter={notifActionFilter}
      onActionFilterChange={setNotifActionFilter}
      onClose={() => setNotifOpen(false)}
    />
  );

  const roleLabel = useMemo(() => {
    const base = getPanelRoleLabel(profile, roleSlugs.length ? roleSlugs : roles);
    if (base === "Super Admin") return t("roles.superAdmin", "Super Admin");
    if (base === "Admin") return t("roles.admin", "Admin");
    if (role === ROLES.RESORT) return t("roles.resortManager", "Resort Manager");
    if (role === ROLES.RESTAURANT) return t("roles.restaurantManager", "Restaurant Manager");
    if (role === ROLES.RESORT_STAFF) return t("roles.resortStaff", "Resort Staff");
    if (role === ROLES.RESTAURANT_STAFF) return t("roles.restaurantStaff", "Restaurant Staff");
    return base || t("roles.staff", "Staff");
  }, [profile, roleSlugs, roles, role, t]);
  const siderBg   = SIDER_BG;

  const currentMenu = useMemo(
    () => buildMenu(dt, t, can, isAdmin, canViewReports, canViewDashboard, role),
    [dt, t, can, isAdmin, canViewReports, canViewDashboard, role],
  );

  const breadcrumbItems = useMemo(
    () => buildRouteBreadcrumbs(location.pathname),
    [location.pathname],
  );

  const menuSelectedKey = useMemo(() => {
    if (location.pathname === "/manager/website") {
      return "/manager/resort?tab=website";
    }
    if (location.pathname === "/manager/resort") {
      const tab = new URLSearchParams(location.search).get("tab") || "website";
      if (tab === "website" || tab === "branch" || tab === "brand") {
        return `/manager/resort?tab=${tab}`;
      }
    }
    return location.pathname;
  }, [location.pathname, location.search]);

  return (
    <DarkModeContext.Provider value={darkMode}>
    <ConfigProvider
      locale={language === "km" ? antdKhmerLocale : undefined}
      theme={getAntdTheme(darkMode)}
    >
      <Layout className="h-screen overflow-hidden">

        {/* ── Sidebar ── */}
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          breakpoint="lg"
          collapsedWidth={0}
          onBreakpoint={(broken) => {
            setSiderBroken(broken);
            if (broken) setCollapsed(true);
          }}
          width={230}
          style={{ background: siderBg }}
          className="rms-sider !fixed !left-0 !top-0 !bottom-0 !h-screen z-[100] overflow-hidden shadow-xl border-r border-white/10"
        >
          {/* Logo */}
          <div className="px-4 py-3 text-center border-b border-white/10 bg-gradient-to-b from-slate-900/40 to-transparent">
            {!collapsed ? (
              <>
                <ResortLogo
                  src={logoUrl}
                  alt="Resort Logo"
                  className="w-16 h-16 rounded-full object-cover mx-auto mb-1 border-2 border-sky-400/30 shadow-md"
                />
                <div className="text-white font-semibold text-sm tracking-wide">{resortName}</div>
                <div className="text-sky-300/90 text-xs">{t("brand.systemTitle", "Resort Management System")}</div>
                <div className="mt-1.5 text-[10px] text-white bg-white/15 rounded-full px-2 py-0.5 inline-block">
                  {roleLabel}
                </div>
              </>
            ) : (
              <ResortLogo
                src={logoUrl}
                alt="Resort Logo"
                className="w-9 h-9 rounded-full object-cover mx-auto border-2 border-white/30"
              />
            )}
          </div>

          {/* Scrollable Menu */}
          <div
            className={`absolute left-0 right-0 bottom-12 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent] ${collapsed ? "top-[60px]" : "top-[145px]"}`}
          >
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[menuSelectedKey]}
              openKeys={collapsed ? [] : openKeys}
              onOpenChange={setOpenKeys}
              items={currentMenu}
              onClick={({ key }) => {
                if (String(key).startsWith("/")) navigate(key);
              }}
              className="rms-sider-menu !border-r-0"
              style={{ background: siderBg }}
            />
          </div>
        </Sider>

        {/* ── Main area ── */}
        {siderBroken && !collapsed && (
          <button
            type="button"
            aria-label={t("dashboard.openMenu", "Open navigation menu")}
            className="fixed inset-0 z-[90] bg-black/40 lg:hidden"
            onClick={() => setCollapsed(true)}
          />
        )}

        <Layout
          className={`flex flex-col h-screen overflow-hidden transition-all duration-300 ${
            collapsed ? "ml-0" : "ml-0 lg:ml-[230px]"
          }`}
        >
          {/* ── Navbar and Global Branch Switcher ── */}
          <Navbar
            darkMode={darkMode}
            setDarkMode={setDarkMode}
            notifPanel={notifPanel}
            unreadCount={unreadCount}
            notifOpen={notifOpen}
            onNotifOpenChange={setNotifOpen}
            handleLogout={handleLogout}
            roleLabel={roleLabel}
            isOnline={isOnline}
            showMobileMenuToggle={siderBroken}
            onMobileMenuToggle={() => setCollapsed((prev) => !prev)}
          />

          {!isOnline && (
            <div
              role="alert"
              aria-live="assertive"
              className="bg-amber-500 text-stone-900 font-medium py-1 px-4 text-center text-sm shadow-md shrink-0 z-50"
            >
              ⚠️ Network Connection Lost — You are currently offline. Backoffice changes cannot be saved until internet connectivity is restored.
            </div>
          )}

          {/* ── Content ── */}
          <Content className={`flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-3 sm:px-4 pt-3 pb-3 transition-colors duration-200 ${darkMode ? "bg-brand-surface-dark" : "bg-brand-surface-light"}`}>
            <nav aria-label="Breadcrumb" className="mb-2">
              <Breadcrumb
                className={darkMode ? "[&_.ant-breadcrumb-link]:!text-slate-400 [&_.ant-breadcrumb-separator]:!text-slate-500 [&_span]:!text-slate-200" : ""}
                items={breadcrumbItems.map((item, index) => {
                  const isLast = index === breadcrumbItems.length - 1;
                  if (!isLast && item.path) {
                    return {
                      title: (
                        <Link to={item.path} className="hover:text-[#FF6B00] transition-colors">
                          {item.title}
                        </Link>
                      ),
                    };
                  }
                  return { title: item.title };
                })}
              />
            </nav>
            <Outlet />
          </Content>
        </Layout>
      </Layout>
    </ConfigProvider>
    </DarkModeContext.Provider>
  );
}

export default function MainLayout() {
  return (
    <DashboardTranslationProvider>
      <MainLayoutShell />
    </DashboardTranslationProvider>
  );
}
