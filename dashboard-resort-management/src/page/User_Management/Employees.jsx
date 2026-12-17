import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MdEdit, MdDelete, MdSearch, MdAdd, MdClose, MdPerson } from "react-icons/md";
import { request } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import { Button, Select, Switch, Tooltip, message } from "antd";
import { KeyOutlined, SafetyOutlined } from "@ant-design/icons";
import ResetPasswordModal from "./ResetPasswordModal";
import ConfirmDialog from "../../components/ConfirmDialog";
import usePermission from "../../util/usePermission";
import useRole from "../../util/useRole";
import { ProfileStore } from "../../store/ProfileStore";
import useCatalogData from "../../hooks/useCatalogData";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import { hasGlobalBranchAccess } from "../../util/branchScope";

const DEPARTMENT_ROLE_MAP = {
  "Front Desk": ["front_desk", "front_desk_supervisor", "receptionist", "resort_staff", "resort_manager"],
  Housekeeping: ["housekeeping", "housekeeping_supervisor", "cleaner"],
  Restaurant: [
    "restaurant_manager",
    "restaurant_cashier",
    "waiter",
    "chef",
    "kitchen_staff",
    "restaurant_staff",
  ],
  Security: ["security", "security_guard", "security_supervisor"],
  Maintenance: ["maintenance", "technician", "engineer"],
};

function primaryBranch(user) {
  const branches = user?.branches ?? [];
  return branches.find((b) => b.pivot?.is_primary || b.is_primary) ?? branches[0] ?? null;
}

function roleRequiresBranch(role) {
  return Boolean(role) && role !== "super_admin";
}

function assignableBranches(branches, profile, roles, selectedBranchId, branchScopeLocked) {
  if (hasGlobalBranchAccess(profile, roles) && !branchScopeLocked) return branches;
  const assignedIds = (profile?.assigned_branches ?? []).map((b) => Number(b.id)).filter(Boolean);
  if (assignedIds.length) return branches.filter((b) => assignedIds.includes(Number(b.id)));
  if (selectedBranchId) return branches.filter((b) => Number(b.id) === Number(selectedBranchId));
  return [];
}

const DEPTS = ["all", "Front Desk", "Housekeeping", "Restaurant", "Security", "Maintenance"];

const STATUS_STYLE = {
  active: { dot: "bg-green-500", light: "bg-green-50 text-green-700 ring-green-200", dark: "bg-green-900/40 text-green-400 ring-green-700" },
  inactive: { dot: "bg-yellow-500", light: "bg-yellow-50 text-yellow-700 ring-yellow-200", dark: "bg-yellow-900/40 text-yellow-400 ring-yellow-700" },
};

function BadgeWithDot({ status, dark }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.inactive;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status?.charAt(0).toUpperCase() + status?.slice(1)}
    </span>
  );
}

const ACTION_BTN =
  "inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0";

function actionBtnClass(variant, dark) {
  if (variant === "edit") {
    return dark
      ? `${ACTION_BTN} bg-[#FF6B00] text-white hover:bg-[#e05e00]`
      : `${ACTION_BTN} bg-[#FF6B00] text-white hover:bg-[#e05e00]`;
  }
  if (variant === "permissions") {
    return dark
      ? `${ACTION_BTN} bg-purple-900/50 text-purple-300 hover:bg-purple-900/80 ring-1 ring-purple-700/60`
      : `${ACTION_BTN} bg-purple-50 text-purple-700 hover:bg-purple-100 ring-1 ring-purple-200`;
  }
  return dark
    ? `${ACTION_BTN} bg-red-900/40 text-red-400 hover:bg-red-900/70 ring-1 ring-red-800/60`
    : `${ACTION_BTN} bg-red-50 text-red-600 hover:bg-red-100 ring-1 ring-red-200`;
}

function EmployeeRowActions({
  employee,
  dark,
  isSelf,
  canUpdate,
  canViewPermissions,
  canDelete,
  onEdit,
  onPermissions,
  onDelete,
}) {
  const showEdit = canUpdate;
  const showPermissions = canViewPermissions;
  const showDelete = canDelete && !isSelf;

  if (!showEdit && !showPermissions && !showDelete) {
    return <span className={dark ? "text-gray-500 text-xs" : "text-[#829AB1] text-xs"}>—</span>;
  }

  return (
    <div className="inline-flex flex-nowrap items-center justify-center gap-1.5">
      {showEdit && (
        <Tooltip title="Edit employee profile, role, and branch">
          <Button
            type="button"
            aria-label={`Edit ${employee.name ?? "employee"}`}
            onClick={() => onEdit(employee)}
            className={actionBtnClass("edit", dark)}
          >
            <MdEdit size={14} aria-hidden />
            Edit
          </Button>
        </Tooltip>
      )}
      {showPermissions && (
        <Tooltip title="Manage permissions for this user">
          <Button
            type="button"
            aria-label={`Permissions for ${employee.name ?? "employee"}`}
            onClick={() => onPermissions(employee)}
            className={actionBtnClass("permissions", dark)}
          >
            <SafetyOutlined aria-hidden />
            Permissions
          </Button>
        </Tooltip>
      )}
      {showDelete && (
        <Tooltip title="Remove staff access (cannot be undone)">
          <Button
            type="button"
            aria-label={`Delete ${employee.name ?? "employee"}`}
            onClick={() => onDelete(employee)}
            className={actionBtnClass("delete", dark)}
          >
            <MdDelete size={14} aria-hidden />
            Delete
          </Button>
        </Tooltip>
      )}
    </div>
  );
}

function EmployeeModal({ employee, onClose, onSaved, onResetPassword, dark, branches, assignableRoles }) {
  const isEdit = !!employee;
  const { profile, roles } = ProfileStore();
  const { selectedBranchId, branchScopeLocked } = useBranchStore();
  const assigned = primaryBranch(employee);
  const branchOptions = assignableBranches(branches, profile, roles, selectedBranchId, branchScopeLocked);
  const defaultBranchId = branchScopeLocked
    ? selectedBranchId ?? undefined
    : assigned?.id ?? undefined;
  const defaultRole =
    assignableRoles.find((r) => r.name === "resort_staff")?.name
    ?? assignableRoles[0]?.name
    ?? "resort_staff";
  const [form, setForm] = useState(
    isEdit
      ? {
        name: employee.name,
        email: employee.email,
        phone: employee.phone ?? "",
        status: employee.status,
        branch_id: assigned?.id ?? defaultBranchId,
        role: employee.roles?.[0]?.name ?? defaultRole,
        login_otp_required: Boolean(employee.login_otp_required),
      }
      : {
        name: "",
        email: "",
        phone: "",
        status: "active",
        branch_id: defaultBranchId,
        role: defaultRole,
        login_otp_required: false,
        password: "",
        password_confirmation: "",
      }
  );
  const [saving, setSaving] = useState(false);
  const [errs, setErrs] = useState({});

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Full name is required.";
    if (!form.email.trim()) e.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = "Please enter a valid email.";
    if (roleRequiresBranch(form.role) && !form.branch_id) {
      e.branch_id = "Branch assignment is required for this role.";
    }
    if (!form.role) e.role = "Role is required.";
    if (!isEdit) {
      if (!form.password || String(form.password).length < 8) {
        e.password = "Temporary password must be at least 8 characters.";
      }
      if (form.password !== form.password_confirmation) {
        e.password_confirmation = "Passwords do not match.";
      }
    }
    setErrs(e);
    return !Object.keys(e).length;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    const { password, password_confirmation, ...profileFields } = form;
    const payload = {
      name: profileFields.name,
      email: profileFields.email,
      phone: profileFields.phone,
      status: profileFields.status,
      role: form.role,
      login_otp_required: Boolean(form.login_otp_required),
    };
    if (form.branch_id) {
      payload.branch_id = Number(form.branch_id);
    }
    const res = isEdit
      ? await request(`admin/users/${employee.id}`, "put", payload)
      : await request("admin/users", "post", { ...payload, password });
    setSaving(false);
    if (res?.errors) {
      const fieldErrs = {};
      ["name", "email", "phone", "role", "branch_id", "password"].forEach((key) => {
        if (res.errors[key]?.help) fieldErrs[key] = res.errors[key].help;
      });
      if (Object.keys(fieldErrs).length) {
        setErrs({ ...fieldErrs, _: res.errors.message });
      } else {
        setErrs({ _: res.errors.message ?? "Failed to save." });
      }
      return;
    }
    if (res?.data) {
      if (res.promoted_from_guest && res.message) {
        message.success(res.message);
      }
      onSaved();
      onClose();
    } else setErrs({ _: "Failed to save." });
  };

  const set = (key) => (e) => {
    setForm(f => ({ ...f, [key]: e.target.value }));
    setErrs(p => ({ ...p, [key]: undefined }));
  };

  const inputCls = (key) => `w-full border rounded-[10px] px-5 py-2.5 text-[15px] focus:outline-none focus:ring-2 ${errs[key] ? "border-red-400 focus:ring-red-400/40" : "focus:ring-[#FF6B00]/30 " + (dark ? "border-gray-600" : "border-[#D9E2EC]")
    } ${dark ? "bg-gray-700 text-gray-100 placeholder-[#829AB1]" : "bg-white text-[#102A43] placeholder:text-[#829AB1]"}`;
  const labelCls = `block text-[14px] font-semibold mb-1 ${dark ? "text-gray-300" : "text-[#486581]"}`;
  const errMsg = (key) => errs[key] && <p className="mt-1 text-xs text-red-500">{errs[key]}</p>;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className={`rounded-xl shadow-2xl w-full max-w-md p-6 ${dark ? "bg-gray-800 border border-gray-700" : "bg-white"}`}>
        <div className="flex items-center justify-between mb-5">
          <h3 className={`text-[18px] font-bold ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
            {isEdit ? "Edit Employee" : "Add Employee"}
          </h3>
          <Button onClick={onClose}><MdClose size={14} /></Button>
        </div>
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Full Name <span className="text-red-500">*</span></label>
            <input value={form.name} onChange={set("name")} className={inputCls("name")} />
            {errMsg("name")}
          </div>
          <div>
            <label className={labelCls}>Email <span className="text-red-500">*</span></label>
            <input type="email" value={form.email} onChange={set("email")} className={inputCls("email")} />
            {errMsg("email")}
          </div>
          <div>
            <label className={labelCls}>Phone</label>
            <input value={form.phone} onChange={set("phone")} className={inputCls("phone")} />
          </div>
          <div>
            <label className={labelCls}>Role <span className="text-red-500">*</span></label>
            <Select
              showSearch
              optionFilterProp="label"
              className="w-full"
              status={errs.role ? "error" : undefined}
              value={form.role}
              onChange={(value) => {
                setForm((f) => ({ ...f, role: value }));
                setErrs((p) => ({ ...p, role: undefined }));
              }}
              options={assignableRoles.map((r) => ({
                value: r.name,
                label: r.display_name || r.name.replaceAll("_", " "),
              }))}
            />
            {form.role === "admin" ? (
              <p className={`mt-1 text-[11px] ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                Branch Admin: assign exactly one primary branch. This user manages only that location.
              </p>
            ) : null}
            {form.role === "super_admin" ? (
              <p className={`mt-1 text-[11px] ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                Super Admin: global access across all branches. Branch assignment is optional.
              </p>
            ) : null}
            {errMsg("role")}
          </div>
          {!isEdit && (
            <>
              <div>
                <label className={labelCls}>
                  Temporary password <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={set("password")}
                  className={inputCls("password")}
                  autoComplete="new-password"
                />
                {errMsg("password")}
                <p className={`mt-1 text-[11px] ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                  Share this securely with the employee. Minimum 8 characters. They sign in at the staff login page only
                  (no self-registration). If this email is already a website guest, they keep guest access and gain
                  staff access with this password.
                </p>
              </div>
              <div>
                <label className={labelCls}>
                  Confirm password <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  value={form.password_confirmation}
                  onChange={set("password_confirmation")}
                  className={inputCls("password_confirmation")}
                  autoComplete="new-password"
                />
                {errMsg("password_confirmation")}
              </div>
            </>
          )}
          <div>
            <label className={labelCls}>Status</label>
            <select value={form.status} onChange={set("status")} className={inputCls("status")}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div className={`flex items-center justify-between gap-3 rounded-[10px] border px-4 py-3 ${dark ? "border-gray-600 bg-gray-700/40" : "border-[#D9E2EC] bg-[#F5F8FC]"}`}>
            <div>
              <p className={`text-sm font-semibold ${dark ? "text-gray-200" : "text-[#102A43]"}`}>Email OTP on login</p>
              <p className={`text-[11px] mt-0.5 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                When on, staff must enter a 6-digit code sent to their email after password sign-in.
              </p>
            </div>
            <Switch
              checked={Boolean(form.login_otp_required)}
              onChange={(checked) => {
                setForm((f) => ({ ...f, login_otp_required: checked }));
              }}
              aria-label="Require email OTP verification on login"
            />
          </div>
          <div>
            <label className={labelCls}>
              Branch {roleRequiresBranch(form.role) ? <span className="text-red-500">*</span> : null}
            </label>
            <Select
              showSearch
              optionFilterProp="label"
              placeholder={
                form.role === "super_admin"
                  ? "Optional for super admin"
                  : roleRequiresBranch(form.role)
                    ? "Assign primary branch"
                    : "Select branch"
              }
              className="w-full"
              disabled={branchScopeLocked}
              allowClear={!roleRequiresBranch(form.role)}
              status={errs.branch_id ? "error" : undefined}
              value={form.branch_id}
              onChange={(value) => {
                setForm((f) => ({ ...f, branch_id: value }));
                setErrs((p) => ({ ...p, branch_id: undefined }));
              }}
              options={branchOptions.map((b) => ({ value: b.id, label: b.name }))}
            />
            {errMsg("branch_id")}
          </div>
          {errs._ && <p className="text-xs text-red-500">{errs._}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 mt-6">
          {isEdit && onResetPassword ? (
            <Button
              type="button"
              onClick={() => onResetPassword(employee)}
              className={`inline-flex items-center gap-1.5 text-sm font-medium ${dark ? "text-purple-400 hover:text-purple-300" : "text-purple-700 hover:text-purple-900"}`}
            >
              <KeyOutlined />
              Reset password
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2 ml-auto">
            <Button onClick={onClose}
              className={`px-4 py-2 text-sm rounded-[8px] border font-semibold ${dark ? "border-gray-600 text-gray-300 hover:bg-gray-700" : "border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"}`}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}
              className="px-4 py-2 text-sm rounded-[8px] bg-[#FF6B00] text-white hover:bg-[#e05e00] disabled:opacity-60 font-semibold">
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Employees() {
  const dark = useDarkMode();
  const navigate = useNavigate();
  const { can } = usePermission();
  const { isSuperAdmin } = useRole();
  const { profile, roles } = ProfileStore();
  const { branches } = useCatalogData();
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);
  const scopedBranchName = useBranchStore((s) => s.scopedBranchName);
  const isGlobalOperator = hasGlobalBranchAccess(profile, roles);
  const [branchFilter, setBranchFilter] = useState(() =>
    selectedBranchId != null ? String(selectedBranchId) : "all",
  );
  const [employees, setEmployees] = useState([]);
  const [allRoles, setAllRoles] = useState([]);
  const [showAdministrators, setShowAdministrators] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dept, setDept] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [perPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [resetUser, setResetUser] = useState(null);
  const [terminateTarget, setTerminateTarget] = useState(null);
  const [terminateBusy, setTerminateBusy] = useState(false);

  const fetchEmployees = useCallback(() => {
    setLoading(true);
    const includeGlobalSuperAdmins = isSuperAdmin && showAdministrators;
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
      exclude_roles: includeGlobalSuperAdmins ? "customer" : isSuperAdmin ? "customer,super_admin" : "customer,admin,super_admin",
    });
    if (!includeGlobalSuperAdmins && profile?.id) {
      params.set("exclude_user_id", String(profile.id));
    }
    if (search.trim()) params.set("search", search.trim());
    if (roleFilter !== "all") {
      params.set("roles", roleFilter);
    } else if (dept !== "all") {
      const matchingRoles = DEPARTMENT_ROLE_MAP[dept] || [];
      if (matchingRoles.length) {
        params.set("roles", matchingRoles.join(","));
      } else {
        params.set("roles", "__no_match__");
      }
    }
    const effectiveBranchId =
      branchScopeLocked && selectedBranchId != null
        ? selectedBranchId
        : branchFilter !== "all"
          ? Number(branchFilter)
          : selectedBranchId;
    const url = withBranchScope(`admin/users?${params.toString()}`, effectiveBranchId);
    request(url, "get")
      .then((res) => {
        if (res?.errors) {
          setEmployees([]);
          setTotal(0);
          return;
        }
        const rows = Array.isArray(res?.data) ? res.data : [];
        setEmployees(rows);
        setTotal(Number(res?.total ?? rows.length));
      })
      .catch(() => {
        setEmployees([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [
    page,
    perPage,
    dept,
    roleFilter,
    search,
    selectedBranchId,
    branchFilter,
    branchScopeLocked,
    profile?.id,
    isSuperAdmin,
    showAdministrators,
  ]);

  useEffect(() => {
    if (branchScopeLocked && selectedBranchId != null) {
      setBranchFilter(String(selectedBranchId));
    }
  }, [branchScopeLocked, selectedBranchId]);

  useEffect(() => {
    request("admin/roles", "get")
      .then((res) => {
        const roles = Array.isArray(res?.data) ? res.data : [];
        setAllRoles(roles);
      })
      .catch(() => setAllRoles([]));
  }, []);

  const availableRoles = useMemo(() => {
    return allRoles.filter((r) => {
      if (r.name === "customer") return false;
      if (r.name === "super_admin" && !(isSuperAdmin && showAdministrators)) return false;
      return true;
    });
  }, [allRoles, isSuperAdmin, showAdministrators]);

  const assignableRolesForModal = useMemo(
    () =>
      allRoles.filter((r) => {
        if (["customer", "guest"].includes(r.name)) return false;
        if (["admin", "super_admin"].includes(r.name) && !isSuperAdmin) return false;
        return true;
      }),
    [allRoles, isSuperAdmin]
  );

  const roleFilterOptions = useMemo(() => {
    const staffRoles = availableRoles;
    if (dept === "all") {
      return [{ value: "all", label: "All roles" }, ...staffRoles.map((r) => ({
        value: r.name,
        label: r.display_name || r.name.replaceAll("_", " "),
      }))];
    }
    const deptRoles = new Set(DEPARTMENT_ROLE_MAP[dept] || []);
    const scoped = staffRoles.filter((r) => deptRoles.has(r.name));
    return [
      { value: "all", label: "All in department" },
      ...scoped.map((r) => ({
        value: r.name,
        label: r.display_name || r.name.replaceAll("_", " "),
      })),
    ];
  }, [availableRoles, dept]);

  useEffect(() => {
    if (roleFilter === "all") return;
    const valid = roleFilterOptions.some((o) => o.value === roleFilter);
    if (!valid) setRoleFilter("all");
  }, [roleFilter, roleFilterOptions]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  const totalPages = Math.max(1, Math.ceil(total / perPage));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const openPermissions = useCallback(
    (emp) => navigate(`/user_management/users/${emp.id}/permissions`),
    [navigate],
  );

  const confirmTerminateEmployee = async () => {
    if (!terminateTarget) return;
    setTerminateBusy(true);
    try {
      const res = await request(`admin/users/${terminateTarget.id}`, "delete");
      if (res?.errors) {
        message.error(res.errors.message ?? "Could not remove employee.");
        return;
      }
      message.success("Employee removed.");
      setTerminateTarget(null);
      fetchEmployees();
    } catch {
      message.error("Could not remove employee.");
    } finally {
      setTerminateBusy(false);
    }
  };

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#486581]";
  const thead = dark ? "bg-gray-700/60" : "bg-[#F5F8FC]";
  const thText = dark ? "text-gray-400" : "text-[#486581]";
  const tbody = dark ? "bg-gray-800 divide-gray-700" : "bg-white divide-[#D9E2EC]";
  const rowHover = dark ? "hover:bg-gray-700/50" : "hover:bg-[#F5F8FC]";
  const cellText = dark ? "text-gray-300" : "text-[#486581]";
  const cellMuted = dark ? "text-[#829AB1]" : "text-[#829AB1]";
  const divider = dark ? "divide-gray-700" : "divide-[#D9E2EC]";
  const filterBg = dark ? "bg-gray-700" : "bg-[#F5F8FC]";
  const filterBtn = dark ? "text-gray-400 hover:text-gray-200" : "text-[#486581] hover:text-[#102A43]";
  const filterAct = dark ? "bg-gray-600 text-gray-100 shadow" : "bg-white text-[#102A43] shadow";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-full min-w-[7.5rem] max-w-[12rem]"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-full min-w-[7.5rem] max-w-[12rem] placeholder:text-[#829AB1]";
  const filterSelectClass = "min-w-[8.5rem] max-w-[14rem] w-full sm:w-[10.5rem] shrink-0";
  const pageBtn = dark
    ? "px-3 py-1.5 rounded-[8px] border border-gray-600 text-xs font-semibold hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300"
    : "px-3 py-1.5 rounded-[8px] border border-[#D9E2EC] text-xs font-semibold text-[#486581] hover:bg-[#F5F8FC] disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className={`rms-page min-h-full w-full min-w-0 max-w-full rounded-xl p-3 sm:p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <h2 className={`text-xl sm:text-2xl font-bold mb-4 sm:mb-5 ${titleCls}`}>Staff &amp; Employee Management</h2>

      <div className={`rounded-xl shadow-sm border overflow-hidden ${card}`}>
        <div className={`px-4 sm:px-6 py-4 border-b flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between min-w-0 ${cardHdr}`}>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-base sm:text-lg font-bold ${titleCls}`}>Employee List</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ring-1 ${dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-[#FFF3E8] text-[#FF6B00] ring-[#FFD4A8]"}`}>
              {total} {showAdministrators && isSuperAdmin ? "users (incl. super admins)" : "employees"}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap w-full min-w-0 flex-1 lg:justify-end">
            <div className={`flex gap-1 rounded-lg p-1 overflow-x-auto max-w-full ${filterBg}`}>
              {DEPTS.map(d => (
                <Button key={d} onClick={() => { setDept(d); setRoleFilter("all"); setPage(1); }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${dept === d ? filterAct : filterBtn}`}>
                  {d === "all" ? "All" : d}
                </Button>
              ))}
            </div>
            {branchScopeLocked && scopedBranchName ? (
              <span className={`px-3 py-1 text-xs font-medium rounded-md ${filterBtn}`}>
                Branch: {scopedBranchName}
              </span>
            ) : isGlobalOperator ? (
              <Select
                size="small"
                value={branchFilter}
                onChange={(value) => {
                  setBranchFilter(value);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "All branches" },
                  ...(branches ?? []).map((b) => ({
                    value: String(b.id),
                    label: b.name + (b.city ? ` · ${b.city}` : ""),
                  })),
                ]}
                className={filterSelectClass}
                aria-label="Filter by branch"
              />
            ) : null}
            {isSuperAdmin && (
              <Button
                onClick={() => {
                  setShowAdministrators((on) => !on);
                  setRoleFilter("all");
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  showAdministrators
                    ? filterAct
                    : filterBtn
                }`}
                aria-pressed={showAdministrators}
              >
                {showAdministrators ? "Hide super admins" : "Show super admins"}
              </Button>
            )}
            <Select
              size="small"
              value={roleFilter}
              onChange={(value) => {
                setRoleFilter(value);
                setPage(1);
              }}
              options={roleFilterOptions}
              className={filterSelectClass}
              aria-label="Filter by system role"
            />
            <div className="relative">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`} />
              <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search…" className={searchCls} />
            </div>
            {can("admin.users.create") && (
              <Button onClick={() => setAdding(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[8px] bg-[#FF6B00] text-white hover:bg-[#e05e00] transition-colors">
                <MdAdd size={14} /> Add Employee
              </Button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto overscroll-x-contain">
          <table className={`min-w-[60rem] w-full divide-y ${divider}`}>
            <thead className={thead}>
              <tr>
                <th className={`px-4 py-3 text-left text-xs font-medium uppercase tracking-wider w-12 ${thText}`}>No.</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Employee</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Role</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Branch</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Phone</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Status</th>
                <th className={`px-6 py-3 text-left text-xs font-medium uppercase tracking-wider ${thText}`}>Joined</th>
                <th className={`px-4 py-3 text-center text-xs font-medium uppercase tracking-wider min-w-[15.5rem] ${thText}`}>Action</th>
              </tr>
            </thead>
            <tbody className={`${tbody} divide-y`}>
              {loading ? (
                <tr><td colSpan={8} className={`py-16 text-center text-sm ${subText}`}>Loading…</td></tr>
              ) : employees.length === 0 ? (
                <tr><td colSpan={8} className={`py-16 text-center text-sm ${subText}`}>No employees found</td></tr>
              ) : employees.map((emp, idx) => {
                const roleName = emp.roles?.[0]?.name;
                const roleLabel = emp.roles?.[0]?.display_name ?? roleName ?? "—";
                const branchLabel = primaryBranch(emp)?.name ?? "—";

                return (
                <tr key={emp.id} className={`transition-colors ${rowHover}`}>
                  <td className={`px-4 py-4 text-sm font-medium ${cellMuted}`}>{(page - 1) * perPage + idx + 1}</td>
                  <td className="px-6 py-4 min-w-[10rem] max-w-[16rem]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white font-semibold text-sm shrink-0 ${dark ? "bg-[#1a3a5c]" : "bg-[#FF6B00]"}`}>
                        {emp.name?.charAt(0).toUpperCase() ?? <MdPerson />}
                      </div>
                      <div className="min-w-0">
                        <p className={`text-sm font-medium truncate ${titleCls}`}>
                          {emp.name}
                          {profile?.id === emp.id && (
                            <span className={`ml-1.5 text-[10px] font-semibold uppercase tracking-wide ${dark ? "text-blue-400" : "text-[#FF6B00]"}`}>
                              (you)
                            </span>
                          )}
                        </p>
                        <p className={`text-xs truncate ${subText}`}>{emp.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={
                        ["admin", "super_admin"].includes(roleName)
                          ? `inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${
                            dark ? "bg-purple-900/40 text-purple-400 ring-purple-700" : "bg-purple-50 text-purple-700 ring-purple-200"
                          }`
                          : `text-sm ${cellText}`
                      }
                    >
                      {roleLabel}
                    </span>
                  </td>
                  <td className={`px-6 py-4 text-sm whitespace-nowrap max-w-[12rem] truncate ${cellText}`} title={branchLabel}>{branchLabel}</td>
                  <td className={`px-6 py-4 whitespace-nowrap text-sm ${cellText}`}>{emp.phone ?? "—"}</td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <BadgeWithDot status={emp.status ?? "active"} dark={dark} />
                  </td>
                  <td className={`px-6 py-4 whitespace-nowrap text-sm ${cellMuted}`}>
                    {emp.created_at?.slice(0, 10) ?? "—"}
                  </td>
                  <td className="px-4 py-4 text-center align-middle whitespace-nowrap">
                    <EmployeeRowActions
                      employee={emp}
                      dark={dark}
                      isSelf={profile?.id === emp.id}
                      canUpdate={can("admin.users.update")}
                      canViewPermissions={can("admin.permissions.view")}
                      canDelete={can("admin.users.delete")}
                      onEdit={setEditing}
                      onPermissions={openPermissions}
                      onDelete={setTerminateTarget}
                    />
                  </td>
                </tr>
              );
              })}
            </tbody>
          </table>
        </div>

        <div className={`px-4 sm:px-6 py-3 border-t flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-sm ${cardHdr} ${subText}`}>
          <span>Page {page} of {totalPages}</span>
          <div className="flex flex-wrap items-center gap-1 justify-end">
            <Button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className={pageBtn}>Previous</Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
              <Button key={p} onClick={() => setPage(p)}
                className={`w-8 h-8 rounded-[8px] text-xs font-semibold transition-colors ${page === p ? "bg-[#FF6B00] text-white" : dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#486581]"
                  }`}>{p}</Button>
            ))}
            <Button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={pageBtn}>Next</Button>
          </div>
        </div>
      </div>

      {(editing || adding) && (
        <EmployeeModal
          employee={editing}
          branches={branches}
          assignableRoles={assignableRolesForModal}
          onClose={() => { setEditing(null); setAdding(false); }}
          onSaved={fetchEmployees}
          onResetPassword={(emp) => {
            setEditing(null);
            setResetUser(emp);
          }}
          dark={dark}
        />
      )}

      <ResetPasswordModal
        user={resetUser}
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        dark={dark}
      />

      <ConfirmDialog
        open={Boolean(terminateTarget)}
        dark={dark}
        title="Terminate employee"
        message={
          terminateTarget
            ? `Staff member: ${terminateTarget.name ?? "Unnamed"} (${terminateTarget.email ?? `ID ${terminateTarget.id}`})`
            : ""
        }
        sub="This action is irreversible. Payroll access and branch assignments will be revoked immediately."
        confirmText="Terminate"
        cancelText="Cancel"
        danger
        loading={terminateBusy}
        onConfirm={confirmTerminateEmployee}
        onCancel={() => !terminateBusy && setTerminateTarget(null)}
      />
    </div>
  );
}
