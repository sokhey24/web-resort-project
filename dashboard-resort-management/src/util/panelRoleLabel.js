import { ROLES } from "./useRole";
import { hasGlobalBranchAccess } from "./branchScope";

/**
 * Label shown near profile / navbar.
 * Super Admin: super_admin role, or platform admin with no branch (global).
 * Admin: branch-assigned admin role only.
 */
export function getPanelRoleLabel(profile, roles) {
  const roleList = Array.isArray(roles) && roles.length
    ? roles
    : (profile?.roles ?? []).map((r) => (typeof r === "string" ? r : r?.name)).filter(Boolean);

  if (roleList.includes(ROLES.SUPER_ADMIN)) {
    return "Super Admin";
  }
  if (roleList.includes(ROLES.ADMIN)) {
    return hasGlobalBranchAccess(profile, roleList) ? "Super Admin" : "Admin";
  }

  const primary = roleList[0] ?? profile?.roles?.[0]?.display_name;
  if (!primary) return "Staff";

  if (typeof primary === "string") {
    return primary.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return "Staff";
}