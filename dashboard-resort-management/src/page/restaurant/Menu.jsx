import { useEffect, useMemo, useState } from "react";
import { MdSearch, MdAdd, MdEdit, MdClose, MdDelete, MdTableRows, MdGridView } from "react-icons/md";
import { Button, message, Pagination, Select, Switch, Table } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import ConfirmDialog from "../../components/ConfirmDialog";
import { request } from "../../util/request";
import { asList } from "../../util/asList";
import { useBranchStore } from "../../store/useBranchStore";
import { withBranchScope } from "../../util/withBranchScope";
import usePermission from "../../util/usePermission";
import config from "../../util/config";
import foodPlaceholder from "../../assets/images/dining/wok_beef_chili.png";

const TABLE_PAGE_SIZE = 8;
const CARDS_PAGE_SIZE = 16;

const STATUS_STYLE = {
  Available: { dot: "bg-green-500", light: "bg-green-50 text-green-700 ring-green-200", dark: "bg-green-900/40 text-green-400 ring-green-700" },
  "Out of Stock": { dot: "bg-red-500", light: "bg-red-50 text-red-700 ring-red-200", dark: "bg-red-900/40 text-red-400 ring-red-700" },
};

function photoUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const base = config.image_path.replace(/\/$/, "");
  return `${base}/${path.replace(/^\//, "")}`;
}

function menuItemImageSrc(item) {
  const raw = item?.image_url || item?.image;
  if (!raw) return foodPlaceholder;
  if (typeof raw === "string" && (raw.startsWith("http://") || raw.startsWith("https://"))) return raw;
  return photoUrl(raw) || foodPlaceholder;
}

function availabilityLabel(item) {
  return item?.is_available === false ? "Out of Stock" : "Available";
}

function mapMenuRow(row) {
  return {
    id: row.id,
    name: row.name ?? "",
    description: row.description ?? "",
    food_category_id: row.food_category_id ?? row.category?.id ?? "",
    category: row.category?.name ?? "—",
    price: Number(row.price ?? 0),
    is_available: row.is_available !== false,
    status: row.status ?? "active",
    image: row.image ?? "",
    is_featured: Boolean(row.is_featured),
    image_url: row.image_url ?? "",
  };
}

function BadgeWithDot({ status, dark }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.Available;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? s.dark : s.light}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}

function categoryOptionLabel(category) {
  const branchName = category.branch?.name;
  if (branchName) return `${category.name} (${branchName})`;
  return category.name;
}

function MenuItemModal({ item, categories, defaultCategoryId, onClose, onSaved, dark }) {
  const isEdit = !!item;
  const [form, setForm] = useState(
    isEdit
      ? {
        name: item.name,
        food_category_id: String(item.food_category_id || ""),
        price: item.price,
        description: item.description || "",
        availability: item.is_available ? "Available" : "Out of Stock",
        is_featured: Boolean(item.is_featured),
      }
      : {
        name: "",
        food_category_id: defaultCategoryId || (categories[0] ? String(categories[0].id) : ""),
        price: "",
        description: "",
        availability: "Available",
        is_featured: false,
      }
  );
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(item ? (item.image_url || photoUrl(item.image)) : "");
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Item name is required.";
    if (!form.food_category_id) e.food_category_id = "Category is required.";
    if (!String(form.price).trim()) e.price = "Price is required.";
    else if (isNaN(form.price) || Number(form.price) < 0) e.price = "Price must be zero or greater.";
    setErrs(e);
    return !Object.keys(e).length;
  };

  const set = (key) => (ev) => {
    setForm((f) => ({ ...f, [key]: ev.target.value }));
    setErrs((p) => ({ ...p, [key]: undefined, _: undefined }));
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    const available = form.availability === "Available";
    const fd = new FormData();
    fd.append("name", form.name.trim());
    fd.append("food_category_id", form.food_category_id);
    fd.append("price", String(Number(form.price)));
    fd.append("description", form.description.trim());
    fd.append("is_available", available ? "1" : "0");
    fd.append("is_featured", form.is_featured ? "1" : "0");
    fd.append("status", "active");
    if (imageFile) fd.append("image", imageFile);

    let res;
    if (isEdit) {
      fd.append("_method", "PUT");
      res = await request(`admin/menu-items/${item.id}`, "post", fd);
    } else {
      res = await request("admin/menu-items", "post", fd);
    }
    setSaving(false);
    if (res?.errors) {
      setErrs({ _: res.errors.message ?? "Failed to save menu item." });
      message.error(res.errors.message ?? "Failed to save menu item.");
      return;
    }
    message.success(isEdit ? "Menu item updated." : "Menu item created.");
    onSaved();
    onClose();
  };

  const inputCls = (key) => `w-full border rounded-[10px] px-5 py-2.5 text-[15px] focus:outline-none focus:ring-2 ${errs[key] ? "border-red-400 focus:ring-red-400/40" : "focus:ring-[#FF6B00]/30 " + (dark ? "border-gray-600" : "border-[#D9E2EC]")
    } ${dark ? "bg-gray-700 text-gray-100" : "bg-white text-[#102A43]"}`;
  const labelCls = `block text-[14px] font-semibold mb-1 ${dark ? "text-gray-300" : "text-[#486581]"}`;
  const errMsg = (key) => errs[key] && <p className="mt-1 text-xs text-red-500">{errs[key]}</p>;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className={`rounded-xl shadow-2xl w-full max-w-sm p-6 max-h-[90vh] overflow-y-auto ${dark ? "bg-gray-800 border border-gray-700" : "bg-white"}`}>
        <div className="flex items-center justify-between mb-5">
          <h3 className={`text-[18px] font-bold ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
            {isEdit ? "Edit Menu Item" : "Add Menu Item"}
          </h3>
          <Button onClick={onClose}><MdClose size={14} /></Button>
        </div>
        {errs._ && <p className="mb-3 text-xs text-red-500">{errs._}</p>}
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Item Name <span className="text-red-500">*</span></label>
            <input value={form.name} onChange={set("name")} className={inputCls("name")} placeholder="e.g. Grilled Salmon" />
            {errMsg("name")}
          </div>
          <div>
            <label className={labelCls}>Category <span className="text-red-500">*</span></label>
            <select value={form.food_category_id} onChange={set("food_category_id")} className={inputCls("food_category_id")}>
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{categoryOptionLabel(c)}</option>
              ))}
            </select>
            {errMsg("food_category_id")}
          </div>
          <div>
            <label className={labelCls}>Price ($) <span className="text-red-500">*</span></label>
            <input type="number" min="0" step="0.01" value={form.price} onChange={set("price")} className={inputCls("price")} placeholder="e.g. 25" />
            {errMsg("price")}
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea value={form.description} onChange={set("description")} rows={3} className={inputCls("description")} placeholder="Optional description" />
          </div>
          <div>
            <label className={labelCls}>Availability</label>
            <select value={form.availability} onChange={set("availability")} className={inputCls("availability")}>
              <option value="Available">Available</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>
              Featured / Chef&apos;s Pick (បង្ហាញលើ Showcase សាខា)
            </label>
            <Switch
              checked={form.is_featured}
              onChange={(checked) => setForm((f) => ({ ...f, is_featured: checked }))}
              checkedChildren="Yes"
              unCheckedChildren="No"
            />
          </div>
          <div>
            <label className={labelCls}>Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setImageFile(file);
                setPreview(URL.createObjectURL(file));
              }}
              className={`block w-full text-xs ${dark ? "text-gray-300" : "text-[#486581]"}`}
            />
            {preview ? (
              <img src={preview} alt="" className="mt-2 w-20 h-20 rounded-lg object-cover ring-1 ring-black/5" />
            ) : null}
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <Button onClick={onClose} className={`px-4 py-2 text-sm rounded-[8px] border font-semibold ${dark ? "border-gray-600 text-gray-300 hover:bg-gray-700" : "border-[#D9E2EC] text-[#486581] hover:bg-[#F5F8FC]"}`}>Cancel</Button>
          <Button disabled={saving} onClick={handleSave} className="px-4 py-2 text-sm rounded-[8px] bg-[#FF6B00] text-white hover:bg-[#e05e00] font-semibold disabled:opacity-60">
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function Menu() {
  const dark = useDarkMode();
  const { canAny, isAdmin } = usePermission();
  const canCreateMenu = isAdmin || canAny("restaurant.menu.create", "restaurant.menu.manage");
  const canEditMenu = isAdmin || canAny("restaurant.menu.update", "restaurant.menu.manage");
  const canDeleteMenu = isAdmin || canAny("restaurant.menu.delete", "restaurant.menu.manage");
  const selectedBranchId = useBranchStore((s) => s.selectedBranchId);
  const branches = useBranchStore((s) => s.branches);
  const branchScopeLocked = useBranchStore((s) => s.branchScopeLocked);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(TABLE_PAGE_SIZE);
  const [cardPage, setCardPage] = useState(1);
  const [data, setData] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [viewMode, setViewMode] = useState("table"); // 'table' | 'cards'

  const load = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([
      request(withBranchScope("admin/menu-items", selectedBranchId), "get"),
      request(withBranchScope("admin/food-categories", selectedBranchId), "get"),
    ]).then(([menuRes, catRes]) => {
      if (menuRes?.errors) {
        setData([]);
        setLoadError(menuRes.errors.message ?? "Could not load menu items.");
        message.error(menuRes.errors.message ?? "Could not load menu items.");
      } else {
        setData(asList(menuRes).map(mapMenuRow));
      }
      if (catRes?.errors) {
        setCategories([]);
      } else {
        setCategories(asList(catRes));
      }
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
  }, [selectedBranchId]);

  const scopedCategories = useMemo(() => {
    if (!selectedBranchId || selectedBranchId === "all") return categories;
    return categories.filter(
      (c) => !c.branch_id || String(c.branch_id) === String(selectedBranchId)
    );
  }, [categories, selectedBranchId]);

  const branchScopedData = useMemo(() => {
    if (!selectedBranchId || selectedBranchId === "all") return data;
    const catIds = new Set(scopedCategories.map((c) => String(c.id)));
    return data.filter((item) => catIds.has(String(item.food_category_id)));
  }, [data, scopedCategories, selectedBranchId]);

  const handleDelete = async () => {
    if (!confirm) return;
    if (!canDeleteMenu) {
      message.error("You do not have permission to delete menu items.");
      setConfirm(null);
      return;
    }
    const res = await request(`admin/menu-items/${confirm.id}`, "delete");
    if (res?.errors) {
      message.error(res.errors.message ?? "Failed to delete menu item.");
    } else {
      message.success("Menu item deleted.");
      load();
    }
    setConfirm(null);
  };

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    for (const item of branchScopedData) {
      const key = String(item.food_category_id ?? "");
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [branchScopedData]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return branchScopedData.filter((d) => {
      if (categoryFilter !== "all" && String(d.food_category_id) !== String(categoryFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q)
        || d.category.toLowerCase().includes(q)
        || availabilityLabel(d).toLowerCase().includes(q)
      );
    });
  }, [branchScopedData, categoryFilter, search]);

  const hasActiveFilters = categoryFilter !== "all" || search.trim() !== "";

  const clearFilters = () => {
    setCategoryFilter("all");
    setSearch("");
    setTablePage(1);
    setCardPage(1);
  };

  const cardHdr = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#486581]";
  const cellText = dark ? "text-gray-300" : "text-[#486581]";
  const cellMuted = dark ? "text-[#829AB1]" : "text-[#829AB1]";
  const searchCls = dark
    ? "pl-9 pr-3 py-1.5 text-sm border border-gray-600 bg-gray-700 text-gray-100 placeholder-[#829AB1] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48"
    : "pl-9 pr-3 py-1.5 text-sm border border-[#D9E2EC] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 w-48 placeholder:text-[#829AB1]";

  const displayedCards = useMemo(() => {
    const start = (cardPage - 1) * CARDS_PAGE_SIZE;
    return filtered.slice(start, start + CARDS_PAGE_SIZE);
  }, [filtered, cardPage]);

  useEffect(() => {
    setTablePage(1);
    setCardPage(1);
    setCategoryFilter("all");
  }, [selectedBranchId]);

  useEffect(() => {
    if (categoryFilter === "all" || !scopedCategories.length) return;
    const exists = scopedCategories.some((c) => String(c.id) === String(categoryFilter));
    if (!exists) setCategoryFilter("all");
  }, [categoryFilter, scopedCategories]);

  useEffect(() => {
    const maxCardPage = Math.max(1, Math.ceil(filtered.length / CARDS_PAGE_SIZE) || 1);
    if (cardPage > maxCardPage) setCardPage(maxCardPage);
  }, [filtered.length, cardPage]);

  useEffect(() => {
    const maxTablePage = Math.max(1, Math.ceil(filtered.length / tablePageSize) || 1);
    if (tablePage > maxTablePage) setTablePage(maxTablePage);
  }, [filtered.length, tablePage, tablePageSize]);

  const tablePagination = useMemo(
    () => ({
      current: tablePage,
      pageSize: tablePageSize,
      total: filtered.length,
      showSizeChanger: true,
      pageSizeOptions: [8, 12, 16, 24],
      showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} items`,
      onChange: (nextPage, nextSize) => {
        if (nextSize && nextSize !== tablePageSize) {
          setTablePageSize(nextSize);
          setTablePage(1);
          return;
        }
        setTablePage(nextPage);
      },
    }),
    [filtered.length, tablePage, tablePageSize]
  );

  const menuTableColumns = useMemo(
    () => [
      {
        title: "No.",
        key: "index",
        width: 56,
        render: (_value, _record, index) => (
          <span className={cellMuted}>{(tablePage - 1) * tablePageSize + index + 1}</span>
        ),
      },
      {
        title: "Photo",
        dataIndex: "image",
        key: "photo",
        width: 88,
        render: (image, record) =>
          image ? (
            <img
              src={photoUrl(image)}
              alt={record.name}
              className="w-14 h-14 rounded-lg object-cover ring-1 ring-black/5"
              loading="lazy"
            />
          ) : (
            <div className={`w-14 h-14 rounded-lg ring-1 ring-black/5 ${dark ? "bg-gray-700" : "bg-[#F5F8FC]"}`} />
          ),
      },
      {
        title: "Item",
        dataIndex: "name",
        key: "name",
        render: (name) => <span className={`font-medium ${titleCls}`}>{name}</span>,
      },
      {
        title: "Category",
        dataIndex: "category",
        key: "category",
        render: (category) => (
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${dark ? "bg-gray-700 text-gray-300 ring-gray-600" : "bg-[#F5F8FC] text-[#486581] ring-gray-200"}`}
          >
            {category}
          </span>
        ),
      },
      {
        title: "Price",
        dataIndex: "price",
        key: "price",
        render: (price) => <span className={cellText}>${price}</span>,
      },
      {
        title: "Status",
        key: "status",
        render: (_, record) => <BadgeWithDot status={availabilityLabel(record)} dark={dark} />,
      },
      {
        title: "Action",
        key: "action",
        align: "center",
        render: (_, item) => (
          <div className="flex items-center justify-center gap-1.5">
            {canEditMenu && (
              <Button
                onClick={() => {
                  setEditing(item);
                  setModal(true);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-xs font-semibold transition-colors ${dark ? "bg-blue-900/40 text-blue-400 hover:bg-blue-900/70" : "bg-[#FFF3E8] text-[#FF6B00] hover:bg-orange-100"}`}
              >
                <MdEdit size={14} /> Edit
              </Button>
            )}
            {canDeleteMenu && (
              <Button
                onClick={() => setConfirm(item)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] text-xs font-semibold transition-colors ${dark ? "bg-red-900/40 text-red-400 hover:bg-red-900/70" : "bg-red-50 text-red-600 hover:bg-red-100"}`}
              >
                <MdDelete size={14} /> Delete
              </Button>
            )}
            {!canEditMenu && !canDeleteMenu && <span className={`text-xs ${cellMuted}`}>—</span>}
          </div>
        ),
      },
    ],
    [canDeleteMenu, canEditMenu, cellMuted, cellText, dark, tablePage, tablePageSize, titleCls]
  );

  return (
    <div className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`} style={{ fontFamily: "Inter, Poppins, sans-serif" }}>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div>
          <h2 className={`text-[26px] font-bold ${titleCls}`}>Restaurant Menu</h2>
          {isAdmin && !branchScopeLocked && selectedBranchId && selectedBranchId !== "all" && (
            <p className={`text-xs mt-1 ${subText}`}>
              Scoped to{" "}
              {branches.find((b) => String(b.id) === String(selectedBranchId))?.name || "branch"}
            </p>
          )}
        </div>
      </div>

      {loadError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between">
          <span>{loadError}</span>
          <Button onClick={load} className="text-red-700 font-medium">Retry</Button>
        </div>
      )}

      {!loading && !scopedCategories.length && !loadError && (
        <p className={`mb-4 text-sm ${subText}`}>Create a food category before adding menu items.</p>
      )}

      <div className="rounded-xl border border-border/80 bg-card shadow-sm">
        <div className="sticky top-0 z-30 px-6 py-4 border-b border-border/80 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white dark:bg-gray-800 shadow-sm rounded-t-xl">
          <div className="flex items-center gap-2">
            <span className={`text-[18px] font-bold ${titleCls}`}>Menu Items</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ring-1 ${dark ? "bg-blue-900/40 text-blue-400 ring-blue-700" : "bg-[#FFF3E8] text-[#FF6B00] ring-[#FFD4A8]"}`}>
              {filtered.length} items
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Menu view mode"
              className={`inline-flex rounded-lg border overflow-hidden shrink-0 ${dark ? "border-gray-600" : "border-[#D9E2EC]"}`}
            >
              {[
                { key: "table", label: "Table view", icon: <MdTableRows size={18} /> },
                { key: "cards", label: "Card grid view", icon: <MdGridView size={18} /> },
              ].map((m) => {
                const active = viewMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    title={m.label}
                    aria-label={m.label}
                    aria-pressed={active}
                    onClick={() => {
                      setViewMode(m.key);
                      setTablePage(1);
                      setCardPage(1);
                    }}
                    className={`px-3 py-1.5 transition-colors ${active
                        ? "bg-[#FF6B00] text-white"
                        : dark
                          ? "bg-gray-800 text-gray-300 hover:bg-gray-700"
                          : "bg-white text-[#486581] hover:bg-[#F5F8FC]"
                      }`}
                  >
                    {m.icon}
                  </button>
                );
              })}
            </div>
            <Select
              showSearch
              optionFilterProp="searchLabel"
              value={categoryFilter}
              disabled={!scopedCategories.length}
              onChange={(val) => {
                setCategoryFilter(val ?? "all");
                setTablePage(1);
                setCardPage(1);
              }}
              className="min-w-[190px]"
              options={[
                {
                  value: "all",
                  searchLabel: "All categories",
                  label: `All categories (${branchScopedData.length})`,
                },
                ...scopedCategories.map((c) => {
                  const baseLabel = categoryOptionLabel(c);
                  const count = categoryCounts.get(String(c.id)) ?? 0;
                  return {
                    value: String(c.id),
                    searchLabel: baseLabel,
                    label: `${baseLabel} (${count})`,
                  };
                }),
              ]}
            />
            <div className="relative">
              <MdSearch className={`absolute left-3 top-1/2 -translate-y-1/2 text-lg ${dark ? "text-gray-400" : "text-gray-400"}`} />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setTablePage(1);
                  setCardPage(1);
                }}
                placeholder="Search item, category…"
                className={searchCls}
              />
            </div>
            {hasActiveFilters && (
              <Button
                type="text"
                size="small"
                onClick={clearFilters}
                className={`text-xs font-medium ${dark ? "text-gray-400 hover:text-gray-200" : "text-[#829AB1] hover:text-[#486581]"}`}
              >
                Clear filters
              </Button>
            )}
            {canCreateMenu && (
              <Button
                type="primary"
                icon={<MdAdd />}
                disabled={!scopedCategories.length}
                onClick={() => {
                  setEditing(null);
                  setModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[8px] !bg-[#FF6B00] hover:!bg-[#e05e00] disabled:opacity-60"
              >
                Add Item
              </Button>
            )}
          </div>
        </div>

        {viewMode === "table" ? (
          <div className="overflow-x-auto px-2 sm:px-4 pb-4">
            <Table
              rowKey="id"
              size="middle"
              loading={loading}
              columns={menuTableColumns}
              dataSource={filtered}
              pagination={tablePagination}
              scroll={{ x: 960 }}
              locale={{
                emptyText: loading ? (
                  "Loading menu…"
                ) : hasActiveFilters && filtered.length === 0 ? (
                  <span className="inline-flex flex-col items-center gap-2 py-6">
                    <span>No items match your filters</span>
                    <Button type="link" size="small" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  </span>
                ) : (
                  "No items found"
                ),
              }}
            />
          </div>
        ) : (
          loading ? (
            <p className={`py-16 px-5 sm:px-6 text-center text-sm ${subText}`}>Loading menu…</p>
          ) : filtered.length === 0 ? (
            <div className={`py-16 px-5 sm:px-6 text-center text-sm ${subText}`}>
              <p>{hasActiveFilters ? "No items match your filters" : "No items found"}</p>
              {hasActiveFilters && (
                <Button type="link" size="small" onClick={clearFilters} className="mt-2">
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <>
            <div className="p-4 sm:p-6 grid w-full grid-cols-4 max-sm:grid-cols-1 gap-4 sm:gap-5">
              {displayedCards.map((item) => {
                const status = availabilityLabel(item);
                const available = item.is_available !== false;
                return (
                  <article
                    key={item.id}
                    className={`min-w-0 w-full rounded-xl border overflow-hidden flex flex-col transition-shadow hover:shadow-md ${dark ? "border-gray-700 bg-gray-800/50" : "border-[#D9E2EC] bg-white"
                      }`}
                  >
                    <div className="aspect-[4/3] w-full rounded-t-xl overflow-hidden relative bg-slate-900">
                      <img
                        src={menuItemImageSrc(item)}
                        alt={item.name}
                        className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <span
                        className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold ring-1 ${available
                            ? dark
                              ? "bg-green-900/80 text-green-300 ring-green-700"
                              : "bg-green-50 text-green-700 ring-green-200"
                            : dark
                              ? "bg-red-900/80 text-red-300 ring-red-700"
                              : "bg-gray-100 text-gray-600 ring-gray-300"
                          }`}
                      >
                        {status}
                      </span>
                    </div>
                    <div className="p-3.5 sm:p-4 flex flex-col flex-1">
                      <span
                        className={`self-start px-2 py-0.5 rounded-full text-[10px] font-medium ring-1 mb-2 ${dark ? "bg-gray-700 text-gray-300 ring-gray-600" : "bg-[#F5F8FC] text-[#486581] ring-gray-200"
                          }`}
                      >
                        {item.category}
                      </span>
                      <h4 className="font-semibold text-foreground text-base truncate">{item.name}</h4>
                      {item.description ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground mt-1">{item.description}</p>
                      ) : (
                        <p className="line-clamp-2 text-xs text-muted-foreground mt-1">—</p>
                      )}
                      <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-500 text-lg">
                          USD {Number(item.price).toFixed(2)}
                        </span>
                        <div className="flex items-center gap-1">
                          {canEditMenu && (
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Edit ${item.name}`}
                              onClick={() => {
                                setEditing(item);
                                setModal(true);
                              }}
                              className={`!h-8 !w-8 !min-w-8 inline-flex items-center justify-center rounded-lg ${dark ? "text-blue-400 hover:!bg-blue-900/40" : "text-[#FF6B00] hover:!bg-orange-50"
                                }`}
                            >
                              <MdEdit size={16} />
                            </Button>
                          )}
                          {canDeleteMenu && (
                            <Button
                              type="text"
                              size="small"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => setConfirm(item)}
                              className={`!h-8 !w-8 !min-w-8 inline-flex items-center justify-center rounded-lg ${dark ? "text-red-400 hover:!bg-red-900/40" : "text-red-600 hover:!bg-red-50"
                                }`}
                            >
                              <MdDelete size={16} />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {filtered.length > CARDS_PAGE_SIZE ? (
              <div className={`px-6 py-4 border-t flex justify-center ${cardHdr}`}>
                <Pagination
                  current={cardPage}
                  pageSize={CARDS_PAGE_SIZE}
                  total={filtered.length}
                  onChange={setCardPage}
                  showTotal={(total, range) => `${range[0]}-${range[1]} of ${total} items`}
                />
              </div>
            ) : null}
            </>
          )
        )}
      </div>

      {modal && (
        <MenuItemModal
          item={editing}
          categories={scopedCategories}
          defaultCategoryId={categoryFilter !== "all" ? categoryFilter : undefined}
          onClose={() => { setModal(false); setEditing(null); }}
          onSaved={load}
          dark={dark}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        dark={dark}
        title="Delete Menu Item"
        message={confirm ? `Remove “${confirm.name}” from the menu?` : ""}
        sub="This cannot be undone."
        confirmText="Yes, Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}