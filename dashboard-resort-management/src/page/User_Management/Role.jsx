import { useCallback, useEffect, useState } from "react";
import { MdEdit, MdDelete, MdAdd, MdClose, MdShield, MdSearch, MdPerson } from "react-icons/md";
import { useDarkMode } from "../../util/DarkModeContext";
import { Button, Modal, Select, message } from "antd";
import { request } from "../../util/request";
import usePermission from "../../util/usePermission";
import useRole from "../../util/useRole";
import { ProfileStore } from "../../store/ProfileStore";
import { useBranchStore } from "../../store/useBranchStore";
import useCatalogData from "../../hooks/useCatalogData";
import { withBranchScope } from "../../util/withBranchScope";
import { hasGlobalBranchAccess } from "../../util/branchScope";

const COLORS = ["bg-purple-500", "bg-blue-500", "bg-orange-500", "bg-green-500", "bg-pink-500", "bg-teal-500"];

const RESERVED_PLATFORM_ROLES = ["admin", "super_admin"];
const USERS_PAGE_SIZE = 10;

function primaryBranch(user) {
  const branches = user?.branches ?? [];
  return branches.find((b) => b.pivot?.is_primary || b.is_primary) ?? branches[0] ?? null;
}

function RoleUsersDialog({ role, open, onClose, dark, canViewUsers }) {
  const { profile, roles: profileRoles } = ProfileStore();
  const { branches } = useCatalogData();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);
  const scopedBranchName = useBranchStore((s) => s.scopedBranchName);
  const isGlobalOperator = hasGlobalBranchAccess(profile, profileRoles);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !role) return;
    setPage(1);
    setSearchInput("");
    setSearch("");
    setBranchFilter(
      branchScopeLocked && selectedBranchId != null ? String(selectedBranchId) : "all",
    );
  }, [open, role?.id, branchScopeLocked, selectedBranchId]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput, open]);

  const fetchUsers = useCallback(() => {
    if (!open || !role || !canViewUsers) return;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(USERS_PAGE_SIZE),
      roles: role.name,
    });
    if (search.trim()) params.set("search", search.trim());

    const effectiveBranch =
      branchScopeLocked && selectedBranchId != null
        ? selectedBranchId
        : branchFilter !== "all"
          ? Number(branchFilter)
          : selectedBranchId;

    const url = withBranchScope(`admin/users?${params.toString()}`, effectiveBranch);
    request(url, "get")
      .then((res) => {
        if (res?.errors) {
          setRows([]);
          setTotal(0);
          return;
        }
        setRows(Array.isArray(res?.data) ? res.data : []);
        setTotal(Number(res?.total ?? 0));
      })
      .catch(() => {
        setRows([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [
    open,
    role,
    canViewUsers,
    page,
    search,
    branchFilter,
    branchScopeLocked,
    selectedBranchId,
  ]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const totalPages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#486581]";
  const borderCls = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const rowCls = dark ? "hover:bg-gray-700/40" : "hover:bg-[#F5F8FC]";
  const searchCls = dark
    ? "pl-9 pr-3 py-2 text-sm border border-gray-600 bg-gray-700 text-gray-100 rounded-lg w-full min-w-0"
    : "pl-9 pr-3 py-2 text-sm border border-[#D9E2EC] rounded-lg w-full min-w-0";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-lg border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 text-gray-300"
    : "px-3 py-1.5 rounded-lg border border-[#D9E2EC] text-xs font-semibold hover:bg-[#F5F8FC] disabled:opacity-40 text-[#486581]";

  const roleLabel = role?.display_name ?? role?.name ?? "Role";

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={672}
      centered
      destroyOnClose
      title={(
        <span className={titleCls}>
          Users with role: {roleLabel}
          <span className={`ml-2 text-xs font-normal ${subText}`}>({role?.name})</span>
        </span>
      )}
      className={dark ? "rms-modal-dark" : ""}
    >
      {!canViewUsers ? (
        <p className={`text-sm ${subText}`}>You do not have permission to view the user directory.</p>
      ) : (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="relative flex-1 min-w-[10rem]">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 ${subText}`} size={18} />
              <input
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name or email…"
                className={searchCls}
              />
            </div>
            {branchScopeLocked && scopedBranchName ? (
              <span className={`text-xs font-medium px-2 py-1 rounded-md ${subText}`}>
                Branch: {scopedBranchName}
              </span>
            ) : isGlobalOperator ? (
              <Select
                size="middle"
                value={branchFilter}
                onChange={(v) => {
                  setBranchFilter(v);
                  setPage(1);
                }}
                className="min-w-[10rem] max-w-[14rem]"
                options={[
                  { value: "all", label: "All branches" },
                  ...(branches ?? []).map((b) => ({
                    value: String(b.id),
                    label: b.name + (b.city ? ` · ${b.city}` : ""),
                  })),
                ]}
              />
            ) : null}
          </div>

          <div className={`rounded-lg border overflow-hidden ${borderCls}`}>
            <div className={`overflow-x-auto max-h-[min(24rem,50vh)] overflow-y-auto`}>
              <table className="min-w-full text-sm">
                <thead className={dark ? "bg-gray-700/60 sticky top-0 z-[1]" : "bg-[#F5F8FC] sticky top-0 z-[1]"}>
                  <tr>
                    <th className={`px-3 py-2 text-left text-xs font-medium uppercase ${subText}`}>User</th>
                    <th className={`px-3 py-2 text-left text-xs font-medium uppercase hidden sm:table-cell ${subText}`}>Branch</th>
                    <th className={`px-3 py-2 text-left text-xs font-medium uppercase ${subText}`}>Status</th>
                  </tr>
                </thead>
                <tbody className={dark ? "divide-y divide-gray-700" : "divide-y divide-[#D9E2EC]"}>
                  {loading ? (
                    <tr>
                      <td colSpan={3} className={`px-3 py-10 text-center ${subText}`}>
                        Loading…
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className={`px-3 py-10 text-center ${subText}`}>
                        No users found for this role.
                      </td>
                    </tr>
                  ) : (
                    rows.map((user) => (
                      <tr key={user.id} className={`transition-colors ${rowCls}`}>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs shrink-0 ${dark ? "bg-[#1a3a5c]" : "bg-[#FF6B00]"}`}>
                              {user.name?.charAt(0)?.toUpperCase() ?? <MdPerson size={14} />}
                            </div>
                            <div className="min-w-0">
                              <p className={`font-medium truncate ${titleCls}`}>{user.name}</p>
                              <p className={`text-xs truncate ${subText}`}>{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className={`px-3 py-2.5 hidden sm:table-cell ${subText}`}>
                          {primaryBranch(user)?.name ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 capitalize">{user.status ?? "active"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-2 mt-4 text-sm ${subText}`}>
            <span>
              {total} user{total === 1 ? "" : "s"} · Page {page} of {totalPages}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={pageBtn}
              >
                Previous
              </Button>
              <Button
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className={pageBtn}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function RoleModal({ role, onClose, onSaved, dark, isSuperAdmin }) {
  const isEdit = !!role;
  const [form, setForm] = useState(
    isEdit
      ? { name: role.name, display_name: role.display_name ?? "", description: role.description ?? "" }
      : { name: "", display_name: "", description: "" }
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const slug = form.name.trim().toLowerCase();
    if (!isEdit && RESERVED_PLATFORM_ROLES.includes(slug) && !isSuperAdmin) {
      message.error("Only a super administrator can create admin or super_admin roles.");
      return;
    }
    setSaving(true);
    const res = isEdit
      ? await request(`admin/roles/${role.id}`, "put", form)
      : await request("admin/roles", "post", form);
    setSaving(false);
    if (res?.data || res?.id) { onSaved(); onClose(); }
  };

  const inputCls = `w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 ${
    dark ? "bg-gray-700 border-gray-600 text-gray-100 placeholder-[#829AB1]" : "bg-white border-[#D9E2EC] text-[#102A43]"
  }`;
  const labelCls = `block text-[14px] font-semibold mb-1 ${dark ? "text-gray-300" : "text-[#486581]"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className={`rounded-xl shadow-2xl w-full max-w-md p-6 ${dark ? "bg-gray-800 border border-gray-700" : "bg-white"}`}>
        <div className="flex items-center justify-between mb-5">
          <h3 className={`text-base font-semibold ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
            {isEdit ? "Edit Role" : "Add Role"}
          </h3>
          <Button onClick={onClose}><MdClose size={14} /></Button>
        </div>
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Role Slug</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className={inputCls} placeholder="e.g. resort_manager" disabled={isEdit} />
          </div>
          <div>
            <label className={labelCls}>Display Name</label>
            <input value={form.display_name} onChange={e => setForm(f => ({ ...f, display_name: e.target.value }))}
              className={inputCls} placeholder="e.g. Resort Manager" />
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              className={`${inputCls} resize-none`} rows={3} />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <Button onClick={onClose}
            className={`px-4 py-2 text-sm rounded-lg border ${dark ? "border-gray-600 text-gray-300 hover:bg-gray-700" : "border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"}`}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}
            className="px-4 py-2 text-sm rounded-[8px] bg-[#FF6B00] text-white hover:bg-[#e05e00] disabled:opacity-60">
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function Role() {
  const dark = useDarkMode();
  const { can } = usePermission();
  const { isSuperAdmin } = useRole();
  const [roles,   setRoles]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [adding,  setAdding]  = useState(false);
  const [usersRole, setUsersRole] = useState(null);

  const load = () => {
    setLoading(true);
    request("admin/roles", "get").then(res => {
      setRoles(Array.isArray(res?.data) ? res.data : []);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const handleDelete = (role) => {
    const label = role.display_name ?? role.name ?? `Role #${role.id}`;
    Modal.confirm({
      title: "Delete role?",
      content: `Permanently delete "${label}"? This action is irreversible and may affect users assigned to this role.`,
      okText: "Delete role",
      okType: "danger",
      cancelText: "Cancel",
      centered: true,
      onOk: async () => {
        const res = await request(`admin/roles/${role.id}`, "delete");
        if (res?.errors) {
          message.error(res.errors.message ?? "Unable to delete role.");
          return;
        }
        message.success("Role deleted.");
        load();
      },
    });
  };

  const card     = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText  = dark ? "text-gray-400" : "text-[#829AB1]";

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className="flex items-center justify-between mb-5">
        <h2 className={`text-[26px] font-bold ${titleCls}`}>Role Management</h2>
        {can("admin.roles.create") && (
          <Button onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-[8px] bg-[#FF6B00] text-white hover:bg-[#e05e00]">
            <MdAdd size={14} /> Add Role
          </Button>
        )}
      </div>

      {isSuperAdmin && (
        <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${dark ? "border-sky-800 bg-sky-950/40 text-sky-200" : "border-sky-200 bg-sky-50 text-sky-900"}`}>
          As <strong>Super Admin</strong>, create custom roles here, then assign them on{" "}
          <strong>Staff &amp; Employees</strong>. Use role <strong>Branch Admin</strong> (<code>admin</code>) with a
          primary branch for each location&apos;s administrator; keep <code>super_admin</code> for global operators only.
        </div>
      )}

      {loading ? (
        <p className={`text-sm ${subText}`}>Loading…</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {roles.map((role, i) => (
            <div key={role.id} className={`rounded-xl border shadow-sm p-5 ${card}`}>
              <div className="flex items-start justify-between mb-4">
                <div className={`w-11 h-11 rounded-xl ${COLORS[i % COLORS.length]} flex items-center justify-center`}>
                  <MdShield size={14} className="text-white" />
                </div>
                <div className="flex gap-1.5">
                  {can("admin.roles.update") && (
                    <Button onClick={() => setEditing(role)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
                        dark ? "bg-blue-900/40 text-blue-400 hover:bg-blue-900/70" : "bg-[#FFF3E8] text-[#FF6B00] hover:bg-orange-100"
                      }`}>
                      <MdEdit size={14} /> Edit
                    </Button>
                  )}
                  {can("admin.roles.delete") && (
                    <Button onClick={() => handleDelete(role)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
                        dark ? "bg-red-900/40 text-red-400 hover:bg-red-900/70" : "bg-red-50 text-red-600 hover:bg-red-100"
                      }`}>
                      <MdDelete size={14} /> Delete
                    </Button>
                  )}
                </div>
              </div>
              <h3 className={`text-base font-bold mb-1 ${titleCls}`}>
                {role.display_name ?? role.name}
                {RESERVED_PLATFORM_ROLES.includes(role.name) ? (
                  <span className={`ml-2 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${dark ? "bg-purple-900/50 text-purple-300" : "bg-purple-100 text-purple-800"}`}>
                    Platform
                  </span>
                ) : null}
              </h3>
              <p className={`text-[11px] mb-1 font-mono ${subText}`}>{role.name}</p>
              <p className={`text-xs leading-relaxed mb-4 ${subText}`}>{role.description ?? "—"}</p>
              <div className={`pt-3 border-t space-y-2 ${dark ? "border-gray-700" : "border-gray-100"}`}>
                <button
                  type="button"
                  disabled={!can("admin.users.view")}
                  onClick={() => can("admin.users.view") && setUsersRole(role)}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 -mx-2 transition-colors text-left ${
                    can("admin.users.view")
                      ? dark
                        ? "hover:bg-gray-700/60 cursor-pointer"
                        : "hover:bg-[#F5F8FC] cursor-pointer"
                      : "cursor-default opacity-80"
                  }`}
                  aria-label={`View users assigned to ${role.display_name ?? role.name}`}
                >
                  <span className={`text-xs ${subText}`}>Users assigned</span>
                  <span className={`text-sm font-semibold ${can("admin.users.view") ? "text-[#FF6B00]" : titleCls}`}>
                    {Number(role.users_count ?? 0)}
                  </span>
                </button>
                <div className="flex items-center justify-between">
                  <span className={`text-xs ${subText}`}>Permissions</span>
                  <span className={`text-sm font-semibold ${titleCls}`}>{role.permissions?.length ?? 0}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {(editing || adding) && (
        <RoleModal
          role={editing}
          onClose={() => { setEditing(null); setAdding(false); }}
          onSaved={load}
          dark={dark}
          isSuperAdmin={isSuperAdmin}
        />
      )}

      <RoleUsersDialog
        role={usersRole}
        open={Boolean(usersRole)}
        onClose={() => setUsersRole(null)}
        dark={dark}
        canViewUsers={can("admin.users.view")}
      />
    </div>
  );
}
