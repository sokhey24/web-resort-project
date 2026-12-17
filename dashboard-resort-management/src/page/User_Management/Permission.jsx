import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { MdShield, MdSearch, MdSave } from "react-icons/md";
import { useDarkMode } from "../../util/DarkModeContext";
import { Button, Modal, Select, Switch, message } from "antd";
import { MdDelete } from "react-icons/md";
import { request } from "../../util/request";
import usePermission from "../../util/usePermission";

const MODULE_LABELS = {
  admin: "Admin",
  resort: "Resort",
  restaurant: "Restaurant",
  other: "Other",
};

const RESOURCE_LABELS = {
  "admin.dashboard": "Dashboard",
  "admin.users": "Users",
  "admin.roles": "Roles",
  "admin.permissions": "Permissions",
  "admin.resorts": "Resorts",
  "admin.reports": "Reports",
  "admin.activity_logs": "Activity Logs",
  "admin.settings": "Settings",
  "admin.coupons": "Coupons",
  "resort.dashboard": "Dashboard",
  "resort.staff": "Staff",
  "resort.rooms": "Rooms",
  "resort.bookings": "Bookings",
  "resort.guests": "User Guests",
  "resort.checkin": "Check-in",
  "resort.checkout": "Check-out",
  "resort.payments": "Payments",
  "resort.invoices": "Invoices",
  "resort.facilities": "Facilities",
  "resort.branches": "Branches",
  "restaurant.dashboard": "Dashboard",
  "restaurant.staff": "Staff",
  "restaurant.menu": "Menu",
  "restaurant.categories": "Categories",
  "restaurant.tables": "Tables",
  "restaurant.reservations": "Table reservations",
  "restaurant.orders": "Orders",
  "restaurant.billing": "Billing",
};

function getResourceKey(permName) {
  const parts = String(permName ?? "").split(".");
  return parts.slice(0, 2).join(".");
}

function getActionKey(permName) {
  const parts = String(permName ?? "").split(".");
  return parts[parts.length - 1] ?? "";
}

function permissionModule(perm) {
  return perm.name?.split(".")[0] ?? "other";
}

/** User Guests area: registered guests vs website guest activity log (not staff audit). */
const GUEST_SUBSECTION_LABELS = {
  list: "User guests",
  activity_log: "User active log",
};

const GUEST_SUBSECTION_ORDER = { list: 0, activity_log: 1 };

function getGuestSubsection(permName) {
  const n = String(permName ?? "");
  if (n.includes(".activity_log.")) return "activity_log";
  if (n.startsWith("resort.guests.")) return "list";
  return null;
}

function parseResourceFilter(value) {
  if (!value || !value.includes("@")) {
    return { resourceKey: value, guestSubsection: null };
  }
  const [resourceKey, guestSubsection] = value.split("@");
  return { resourceKey, guestSubsection };
}

const PER_PAGE = 10;

const QUICK_FILTER_PRESETS = [
  { id: "users", label: "Users", resource: "admin.users", module: "admin" },
  { id: "roles", label: "Roles & perms", resource: "all", module: "admin", resources: ["admin.roles", "admin.permissions"] },
  { id: "bookings", label: "Bookings", resource: "resort.bookings", module: "resort" },
  { id: "guests", label: "User Guests", resource: "resort.guests", module: "resort", guestAreaOnly: true },
  { id: "menu", label: "Restaurant", resource: "all", module: "restaurant" },
];

const ASSIGNMENT_FILTER_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "enabled", label: "Enabled only" },
  { value: "disabled", label: "Disabled only" },
];

export default function Permission() {
  const dark = useDarkMode();
  const { can } = usePermission();
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [activeRole, setActiveRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [draftAssignedIds, setDraftAssignedIds] = useState(() => new Set());
  const [savedAssignedIds, setSavedAssignedIds] = useState(() => new Set());
  const [savingAll, setSavingAll] = useState(false);
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [quickPreset, setQuickPreset] = useState(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        request("admin/roles", "get"),
        request("admin/permissions", "get"),
      ]);
      const rolesData = Array.isArray(rolesRes?.data) ? rolesRes.data : [];
      const permsData = Array.isArray(permsRes)
        ? permsRes
        : Array.isArray(permsRes?.data)
          ? permsRes.data
          : [];
      setRoles(rolesData);
      setPermissions(permsData);
      setActiveRole((prev) => prev ?? rolesData[0]?.id ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const currentRole = roles.find((r) => r.id === activeRole);

  const syncDraftFromRole = useCallback((role) => {
    const ids = new Set((role?.permissions ?? []).map((p) => p.id));
    setDraftAssignedIds(ids);
    setSavedAssignedIds(ids);
  }, []);

  useEffect(() => {
    if (currentRole) syncDraftFromRole(currentRole);
  }, [activeRole, currentRole?.id, syncDraftFromRole]);

  /** Roles that only manage User Guests see that permission area automatically. */
  useEffect(() => {
    if (!currentRole || loading) return;
    const names = (currentRole.permissions ?? []).map((p) => p.name).filter(Boolean);
    if (!names.length) return;
    if (!names.every((n) => n.startsWith("resort.guests."))) return;
    setQuickPreset("guests");
    setModuleFilter("resort");
    setResourceFilter("all");
    setAssignmentFilter("all");
    setActionFilter("all");
    setSearch("");
    setPage(1);
  }, [activeRole, currentRole?.id, loading]);

  const isDirty = useMemo(() => {
    if (savedAssignedIds.size !== draftAssignedIds.size) return true;
    for (const id of savedAssignedIds) {
      if (!draftAssignedIds.has(id)) return true;
    }
    return false;
  }, [savedAssignedIds, draftAssignedIds]);

  const assignedIds = draftAssignedIds;

  const moduleFilterOptions = useMemo(() => {
    const modules = new Set(
      permissions.map((p) => p.name?.split(".")[0] ?? "other")
    );
    return [
      { value: "all", label: "All modules" },
      ...[...modules].sort((a, b) => a.localeCompare(b)).map((m) => ({
        value: m,
        label: MODULE_LABELS[m] ?? m,
      })),
    ];
  }, [permissions]);

  const resourceFilterOptions = useMemo(() => {
    const keys = new Set();
    for (const p of permissions) {
      const mod = p.name?.split(".")[0] ?? "other";
      if (moduleFilter !== "all" && mod !== moduleFilter) continue;
      const key = getResourceKey(p.name);
      if (key.includes(".")) keys.add(key);
    }
    const base = [
      { value: "all", label: "All areas" },
      ...[...keys].sort((a, b) => a.localeCompare(b)).map((key) => ({
        value: key,
        label: RESOURCE_LABELS[key] ?? key.replaceAll("_", " "),
      })),
    ];
    if (keys.has("resort.guests")) {
      const guestIdx = base.findIndex((o) => o.value === "resort.guests");
      const insertAt = guestIdx >= 0 ? guestIdx + 1 : base.length;
      base.splice(
        insertAt,
        0,
        { value: "resort.guests@list", label: "User guests" },
        { value: "resort.guests@activity_log", label: "User active log" },
      );
    }
    return base;
  }, [permissions, moduleFilter]);

  useEffect(() => {
    if (resourceFilter === "all") return;
    const valid = resourceFilterOptions.some((o) => o.value === resourceFilter);
    if (!valid) setResourceFilter("all");
  }, [resourceFilter, resourceFilterOptions]);

  const actionFilterOptions = useMemo(() => {
    const actions = new Set(permissions.map((p) => getActionKey(p.name)).filter(Boolean));
    return [
      { value: "all", label: "All actions" },
      ...[...actions].sort((a, b) => a.localeCompare(b)).map((a) => ({
        value: a,
        label: a.replaceAll("_", " "),
      })),
    ];
  }, [permissions]);

  const filtersActive =
    Boolean(search.trim()) ||
    moduleFilter !== "all" ||
    resourceFilter !== "all" ||
    assignmentFilter !== "all" ||
    actionFilter !== "all" ||
    quickPreset != null;

  const clearFilters = () => {
    setSearch("");
    setModuleFilter("all");
    setResourceFilter("all");
    setAssignmentFilter("all");
    setActionFilter("all");
    setQuickPreset(null);
    setPage(1);
  };

  const applyQuickPreset = (preset) => {
    if (quickPreset === preset.id) {
      clearFilters();
      return;
    }
    setQuickPreset(preset.id);
    setModuleFilter(preset.module ?? "all");
    if (preset.resources?.length) {
      setResourceFilter("all");
    } else {
      setResourceFilter(preset.resource === "all" ? "all" : preset.resource);
    }
    setPage(1);
  };

  const filteredPermissions = useMemo(() => {
    const preset = QUICK_FILTER_PRESETS.find((p) => p.id === quickPreset);
    const q = search.trim().toLowerCase();
    const { resourceKey: filterResourceKey, guestSubsection: filterGuestSub } = parseResourceFilter(resourceFilter);

    return permissions.filter((p) => {
      const mod = permissionModule(p);
      if (moduleFilter !== "all" && mod !== moduleFilter) return false;
      const resourceKey = getResourceKey(p.name);
      if (preset?.guestAreaOnly) {
        if (resourceKey !== "resort.guests" || !getGuestSubsection(p.name)) return false;
      }
      if (preset?.resources?.length) {
        if (!preset.resources.includes(resourceKey)) return false;
      } else if (resourceFilter !== "all") {
        if (resourceKey !== filterResourceKey) return false;
        if (filterGuestSub && getGuestSubsection(p.name) !== filterGuestSub) return false;
      }
      if (actionFilter !== "all" && getActionKey(p.name) !== actionFilter) return false;
      const assigned = assignedIds.has(p.id);
      if (assignmentFilter === "enabled" && !assigned) return false;
      if (assignmentFilter === "disabled" && assigned) return false;
      if (
        q &&
        !p.name?.toLowerCase().includes(q) &&
        !p.description?.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    permissions,
    search,
    moduleFilter,
    resourceFilter,
    assignmentFilter,
    actionFilter,
    quickPreset,
    assignedIds,
  ]);

  const sortedFiltered = useMemo(
    () =>
      [...filteredPermissions].sort((a, b) => {
        const modA = permissionModule(a);
        const modB = permissionModule(b);
        if (modA !== modB) return modA.localeCompare(modB);
        const subA = getGuestSubsection(a.name);
        const subB = getGuestSubsection(b.name);
        if (subA && subB && subA !== subB) {
          return (GUEST_SUBSECTION_ORDER[subA] ?? 0) - (GUEST_SUBSECTION_ORDER[subB] ?? 0);
        }
        return String(a.name).localeCompare(String(b.name));
      }),
    [filteredPermissions]
  );

  const totalFiltered = sortedFiltered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PER_PAGE));

  useEffect(() => {
    setPage(1);
  }, [search, moduleFilter, resourceFilter, assignmentFilter, actionFilter, quickPreset, activeRole]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageStart = totalFiltered === 0 ? 0 : (page - 1) * PER_PAGE + 1;
  const pageEnd = Math.min(page * PER_PAGE, totalFiltered);
  const pageItems = sortedFiltered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const assignedInView = useMemo(
    () => filteredPermissions.filter((p) => assignedIds.has(p.id)).length,
    [filteredPermissions, assignedIds]
  );

  const toggleDraft = (permId) => {
    if (!can("admin.roles.update") || savingAll) return;
    setDraftAssignedIds((prev) => {
      const next = new Set(prev);
      if (next.has(permId)) next.delete(permId);
      else next.add(permId);
      return next;
    });
  };

  const selectRole = (roleId) => {
    if (roleId === activeRole) return;
    if (isDirty) {
      Modal.confirm({
        title: "Discard unsaved changes?",
        content: "You have unsaved permission changes for this role. Switching roles will lose them.",
        okText: "Discard",
        cancelText: "Stay",
        centered: true,
        onOk: () => setActiveRole(roleId),
      });
      return;
    }
    setActiveRole(roleId);
  };

  const saveRolePermissions = async () => {
    if (!activeRole || !can("admin.roles.update") || !isDirty || savingAll) return;
    setSavingAll(true);
    try {
      const toAdd = [...draftAssignedIds].filter((id) => !savedAssignedIds.has(id));
      const toRemove = [...savedAssignedIds].filter((id) => !draftAssignedIds.has(id));

      if (toRemove.length) {
        const res = await request(`admin/roles/${activeRole}/permissions`, "delete", {
          permissions: toRemove,
        });
        if (res?.errors) {
          message.error(res.errors.message ?? "Failed to revoke permissions.");
          return;
        }
      }
      if (toAdd.length) {
        const res = await request(`admin/roles/${activeRole}/permissions`, "post", {
          permissions: toAdd,
        });
        if (res?.errors) {
          message.error(res.errors.message ?? "Failed to assign permissions.");
          return;
        }
      }

      const nextPerms = permissions.filter((p) => draftAssignedIds.has(p.id));
      setRoles((prev) =>
        prev.map((r) => (r.id === activeRole ? { ...r, permissions: nextPerms } : r)),
      );
      setSavedAssignedIds(new Set(draftAssignedIds));
      message.success("Role permissions saved.");
    } finally {
      setSavingAll(false);
    }
  };

  const handleDeletePermission = (perm) => {
    const label = perm?.name ?? `Permission #${perm?.id}`;
    Modal.confirm({
      title: "Delete permission?",
      content: `Permanently delete "${label}"? This action is irreversible and will remove it from all role assignments.`,
      okText: "Delete permission",
      okType: "danger",
      cancelText: "Cancel",
      centered: true,
      onOk: async () => {
        const res = await request(`admin/permissions/${perm.id}`, "delete");
        if (res?.errors) {
          message.error(res.errors.message ?? "Unable to delete permission.");
          return;
        }
        message.success("Permission deleted.");
        load();
      },
    });
  };

  const COLORS = [
    "bg-purple-500",
    "bg-blue-500",
    "bg-orange-500",
    "bg-green-500",
    "bg-pink-500",
    "bg-teal-500",
  ];

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const thText = dark ? "text-gray-400" : "text-[#829AB1]";
  const rowHover = dark ? "hover:bg-gray-700/30" : "hover:bg-[#F5F8FC]";
  const divider = dark ? "divide-gray-700" : "divide-gray-200";
  const searchCls = dark
    ? "pl-9 pr-3 py-2 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-full sm:w-56"
    : "pl-9 pr-3 py-2 text-sm border border-[#D9E2EC] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-full sm:w-56 placeholder:text-[#829AB1]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const filterBg = dark ? "bg-gray-700" : "bg-[#F5F8FC]";
  const filterBtn = dark ? "text-gray-400 hover:text-gray-200" : "text-[#486581] hover:text-[#102A43]";
  const filterAct = dark ? "bg-gray-600 text-gray-100 shadow" : "bg-white text-[#102A43] shadow";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold text-[#486581] hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  const canDeletePerm = can("admin.permissions.delete");
  const canEditRole = can("admin.roles.update");

  if (loading) {
    return (
      <div className={`min-h-full rounded-xl p-4 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}>
        <p className={`text-sm ${subText}`}>Loading…</p>
      </div>
    );
  }

  return (
    <div
      className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <div className="flex flex-col gap-1 mb-5">
        <h2 className={`text-[26px] font-bold ${titleCls}`}>Permission Management</h2>
        <p className={`text-sm ${subText}`}>
          Assign capabilities to each role. Per-user overrides are on Staff → Permissions.
        </p>
      </div>

      <div className="flex gap-2 mb-5 overflow-x-auto pb-1 flex-nowrap">
        {roles.map((r, i) => (
          <Button
            key={r.id}
            onClick={() => selectRole(r.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-all shrink-0 ${
              activeRole === r.id
                ? `${COLORS[i % COLORS.length]} text-white border-transparent shadow-md`
                : dark
                  ? "bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700"
                  : "bg-white border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"
            }`}
          >
            <MdShield size={14} />
            {r.display_name ?? r.name}
          </Button>
        ))}
      </div>

      <div className={`rounded-xl border shadow-sm overflow-hidden ${card}`}>
        <div
          className={`px-6 py-4 border-b flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${dark ? "border-gray-700" : "border-[#D9E2EC]"}`}
        >
          <div>
            <p className={`text-sm font-medium ${titleCls}`}>
              Permissions for:{" "}
              <span className="font-bold">{currentRole?.display_name ?? currentRole?.name ?? "—"}</span>
            </p>
            <p className={`text-xs mt-0.5 ${subText}`}>
              {canEditRole
                ? "Toggle permissions for this role, then click Save changes."
                : "View-only — you cannot change role permissions."}
            </p>
            {isDirty && canEditRole && (
              <p className="text-xs mt-1 text-amber-600 dark:text-amber-400 font-medium">
                Unsaved changes — press Save to apply.
              </p>
            )}
          </div>
          <div className="flex flex-col items-stretch sm:items-end gap-2 w-full sm:w-auto">
            {canEditRole && (
              <Button
                type="primary"
                disabled={!isDirty || savingAll}
                loading={savingAll}
                onClick={saveRolePermissions}
                className="!inline-flex items-center gap-1.5 !bg-[#FF6B00] !border-[#FF6B00] hover:!bg-[#e05e00] disabled:opacity-50"
              >
                <MdSave size={14} />
                Save changes
              </Button>
            )}
            <div className="flex flex-wrap gap-2 self-start sm:self-end">
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-semibold ring-1 ${
                  dark
                    ? "bg-blue-900/40 text-blue-400 ring-blue-700"
                    : "bg-[#FFF3E8] text-[#FF6B00] ring-[#FFD4A8]"
                }`}
              >
                {assignedInView} / {totalFiltered} enabled
                {filtersActive ? " · filtered" : ""}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-semibold ring-1 ${
                  dark
                    ? "bg-gray-700 text-gray-300 ring-gray-600"
                    : "bg-white text-[#486581] ring-[#D9E2EC]"
                }`}
              >
                Total: {totalFiltered} permission{totalFiltered === 1 ? "" : "s"}
              </span>
            </div>
            <div className={`flex gap-1 rounded-lg p-1 overflow-x-auto flex-nowrap w-full justify-end ${filterBg}`}>
              {QUICK_FILTER_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="small"
                  onClick={() => applyQuickPreset(preset)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    quickPreset === preset.id ? filterAct : filterBtn
                  }`}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-end">
              <Select
                size="small"
                value={moduleFilter}
                onChange={(v) => {
                  setModuleFilter(v);
                  setQuickPreset(null);
                  setPage(1);
                }}
                options={moduleFilterOptions}
                style={{ minWidth: 128 }}
                aria-label="Filter by module"
              />
              <Select
                size="small"
                value={resourceFilter}
                onChange={(v) => {
                  setResourceFilter(v);
                  setQuickPreset(null);
                  setPage(1);
                }}
                options={resourceFilterOptions}
                style={{ minWidth: 140 }}
                aria-label="Filter by area"
                showSearch
                optionFilterProp="label"
                placeholder="Area (e.g. Users)"
              />
              <Select
                size="small"
                value={actionFilter}
                onChange={(v) => {
                  setActionFilter(v);
                  setPage(1);
                }}
                options={actionFilterOptions}
                style={{ minWidth: 120 }}
                aria-label="Filter by action"
                showSearch
                optionFilterProp="label"
                placeholder="Action (view, create…)"
              />
              <Select
                size="small"
                value={assignmentFilter}
                onChange={(v) => {
                  setAssignmentFilter(v);
                  setPage(1);
                }}
                options={ASSIGNMENT_FILTER_OPTIONS}
                style={{ minWidth: 128 }}
                aria-label="Filter by assignment status"
              />
              <div className="relative">
                <MdSearch
                  className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`}
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search permissions…"
                  className={searchCls}
                  aria-label="Search permissions"
                />
              </div>
              {filtersActive && (
                <Button size="small" type="link" onClick={clearFilters} className="!text-xs">
                  Clear filters
                </Button>
              )}
            </div>
          </div>
        </div>

        {totalFiltered === 0 ? (
          <p className={`px-6 py-12 text-center text-sm ${subText}`}>
            No permissions match your filters.{" "}
            {filtersActive && (
              <button type="button" onClick={clearFilters} className="text-[#FF6B00] font-medium hover:underline">
                Clear filters
              </button>
            )}
          </p>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className={`min-w-full divide-y ${divider}`}>
              <thead className={dark ? "bg-gray-700/60" : "bg-[#F5F8FC]"}>
                <tr>
                  <th
                    className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider w-12 ${thText}`}
                  >
                    No.
                  </th>
                  <th
                    className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}
                  >
                    Permission
                  </th>
                  <th
                    className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}
                  >
                    Description
                  </th>
                  <th
                    className={`px-4 py-3 text-center text-xs font-medium uppercase tracking-wider w-28 ${thText}`}
                  >
                    Assigned
                  </th>
                  {canDeletePerm && (
                    <th
                      className={`px-4 py-3 text-center text-xs font-medium uppercase tracking-wider w-20 ${thText}`}
                    >
                      Remove
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className={`divide-y ${divider}`}>
                {pageItems.map((perm, idx) => {
                  const has = assignedIds.has(perm.id);
                  const mod = permissionModule(perm);
                  const prevMod = idx > 0 ? permissionModule(pageItems[idx - 1]) : null;
                  const showModuleHdr = idx === 0 || mod !== prevMod;
                  const guestSub = getGuestSubsection(perm.name);
                  const prevGuestSub = idx > 0 ? getGuestSubsection(pageItems[idx - 1].name) : null;
                  const showGuestSubHdr =
                    guestSub && (idx === 0 || guestSub !== prevGuestSub || showModuleHdr);
                  const rowNo = pageStart + idx;
                  return (
                    <Fragment key={perm.id}>
                      {showModuleHdr && (
                        <tr className={dark ? "bg-gray-700/40" : "bg-[#F5F8FC]/80"}>
                          <td
                            colSpan={canDeletePerm ? 5 : 4}
                            className={`px-6 py-2 text-xs font-semibold uppercase tracking-wider ${thText}`}
                          >
                            {MODULE_LABELS[mod] ?? mod}
                          </td>
                        </tr>
                      )}
                      {showGuestSubHdr && (
                        <tr className={dark ? "bg-gray-800/60" : "bg-white"}>
                          <td
                            colSpan={canDeletePerm ? 5 : 4}
                            className={`px-8 py-1.5 text-[11px] font-semibold tracking-wide ${titleCls}`}
                          >
                            {GUEST_SUBSECTION_LABELS[guestSub]}
                          </td>
                        </tr>
                      )}
                      <tr className={`transition-colors ${rowHover}`}>
                        <td className={`px-4 py-3 text-sm font-medium ${subText}`}>{rowNo}</td>
                        <td className={`px-6 py-3 text-sm font-mono ${titleCls}`}>{perm.name}</td>
                        <td className={`px-4 py-3 text-xs ${subText}`}>{perm.description || "—"}</td>
                        <td className="px-4 py-3 text-center">
                          <Switch
                            checked={has}
                            onChange={() => toggleDraft(perm.id)}
                            disabled={!canEditRole || savingAll}
                            size="small"
                            aria-label={`${has ? "Revoke" : "Grant"} ${perm.name}`}
                          />
                        </td>
                        {canDeletePerm && (
                          <td className="px-4 py-3 text-center">
                            <Button
                              type="text"
                              danger
                              onClick={() => handleDeletePermission(perm)}
                              icon={<MdDelete size={14} />}
                              aria-label={`Delete permission ${perm.name}`}
                            />
                          </td>
                        )}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className={`px-6 py-3 border-t flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-sm ${cardHdr} ${subText}`}>
            <span>
              Showing {pageStart}–{pageEnd} of {totalFiltered} · Page {page} of {totalPages}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {canEditRole && (
                <Button
                  type="primary"
                  disabled={!isDirty || savingAll}
                  loading={savingAll}
                  onClick={saveRolePermissions}
                  className="!inline-flex items-center gap-1.5 !bg-[#FF6B00] !border-[#FF6B00] hover:!bg-[#e05e00] disabled:opacity-50"
                >
                  <MdSave size={14} />
                  Save changes
                </Button>
              )}
            <div className="flex items-center gap-1 flex-wrap">
              <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className={pageBtn}>
                Previous
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <Button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-8 h-8 rounded-[8px] text-xs font-semibold transition-colors ${
                    page === p
                      ? "bg-[#FF6B00] text-white"
                      : dark
                        ? "hover:bg-gray-700 text-gray-400"
                        : "hover:bg-[#F5F8FC] text-[#486581]"
                  }`}
                >
                  {p}
                </Button>
              ))}
              <Button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className={pageBtn}
              >
                Next
              </Button>
            </div>
            </div>
          </div>
          </>
        )}
      </div>
    </div>
  );
}