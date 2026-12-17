/**
 * Global branch bypass: super_admin, or platform admin with no branch assignment.
 * Branch-assigned admins behave like branch managers (one branch scope).
 */
export function hasGlobalBranchAccess(profile, roles) {
  if (!profile) return false;

  const roleList = Array.isArray(roles) && roles.length
    ? roles
    : (profile.roles ?? []).map((r) => (typeof r === "string" ? r : r?.name)).filter(Boolean);

  if (roleList.includes("super_admin")) return true;
  if (roleList.includes("admin")) {
    const assigned = profile.assigned_branches ?? [];
    return assigned.length === 0;
  }

  return false;
}