import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import {
  MdAdd,
  MdArrowDownward,
  MdArrowUpward,
  MdDelete,
  MdEdit,
  MdMenu,
  MdRefresh,
  MdSave,
} from "react-icons/md";
import { request } from "../../../util/request";
import { BilingualField } from "../../../components/cms/BilingualField";
import { CmsBilingualScalarGroup } from "../../../components/cms/CmsScalarField";
import { useCmsTheme } from "../../../components/cms/cmsTheme";
import {
  getCmsValue,
  makeUniqueId,
  parseCmsList,
  slugifyId,
} from "../../../components/cms/websiteContentUtils";

/** Guest-site defaults when brand / name & tagline are not in CMS yet. */
const GUEST_BRAND_DEFAULTS = {
  name: "SOLARA",
  name_km: "សូឡារ៉ា",
  tagline: "Resort & Spa",
  tagline_km: "រមណីយដ្ឋាន & ស្ប៉ា",
};

function guestBrandParts(grouped, lang) {
  const isKm = lang === "km";
  const name =
    getCmsValue(grouped, "brand", isKm ? "name_km" : "name") ||
    (isKm ? GUEST_BRAND_DEFAULTS.name_km : GUEST_BRAND_DEFAULTS.name);
  const tagline =
    getCmsValue(grouped, "brand", isKm ? "tagline_km" : "tagline") ||
    (isKm ? GUEST_BRAND_DEFAULTS.tagline_km : GUEST_BRAND_DEFAULTS.tagline);
  return { name, tagline };
}
import usePermission from "../../../util/usePermission";

const API = "admin/website-content";
const SECTION = "navigation";
const KEY = "main_menu";

const ICON_HINTS = ["Utensils", "Wine", "Sparkles", "Compass", "Camera", "MapPin", "Leaf", "Star"];

/** Canonical Solara guest navbar (EN / KM). */
export function getSolaraDefaultMenu() {
  return [
    {
      id: "nav-home",
      label_en: "Home",
      label_km: "ទំព័រដើម",
      path: "/",
      is_dropdown: false,
      order: 1,
      is_active: true,
      dropdown_items: [],
    },
    {
      id: "nav-rooms",
      label_en: "Rooms",
      label_km: "បន្ទប់ស្នាក់នៅ",
      path: "/rooms",
      is_dropdown: false,
      order: 2,
      is_active: true,
      dropdown_items: [],
    },
    {
      id: "nav-sanctuaries",
      label_en: "Sanctuaries",
      label_km: "ជម្រកសាខា",
      path: "/facilities",
      is_dropdown: false,
      order: 3,
      is_active: true,
      dropdown_items: [],
    },
    {
      id: "nav-services",
      label_en: "Services",
      label_km: "សេវាកម្ម",
      path: "",
      is_dropdown: true,
      order: 4,
      is_active: true,
      dropdown_items: [
        {
          id: "sub-dining",
          label_en: "Dining",
          label_km: "ភោជនីយដ្ឋាន & ឡៅនជ",
          path: "/dining",
          desc_en: "Signature culinary journeys",
          desc_km: "ដំណើរការអាហារបែបប្រណីត",
          icon: "Utensils",
          order: 1,
        },
        {
          id: "sub-spa",
          label_en: "Spa",
          label_km: "ស្ប៉ & សុខភាព",
          path: "/services",
          desc_en: "Holistic treatments & butler care",
          desc_km: "ការថែទាំទូលំទូលាយ & អ្នកបម្រើ",
          icon: "Sparkles",
          order: 2,
        },
        {
          id: "sub-activities",
          label_en: "Activities",
          label_km: "សកម្មភាពជ្រើសរើស",
          path: "/activities",
          desc_en: "Excursions, cruises & adventures",
          desc_km: "ដំណើរកម្សាន្ត ការជិះទូក & ផ្នែកផ្សងព្រេង",
          icon: "Compass",
          order: 3,
        },
        {
          id: "sub-gallery",
          label_en: "Gallery",
          label_km: "វិចិត្រសាលជម្រក",
          path: "/gallery",
          desc_en: "Sanctuary architecture in pictures",
          desc_km: "ស្ថាបត្យកម្មជម្រកជារូបភាព",
          icon: "Camera",
          order: 4,
        },
      ],
    },
    {
      id: "nav-about",
      label_en: "About Us",
      label_km: "អំពីយើង",
      path: "/about",
      is_dropdown: false,
      order: 5,
      is_active: true,
      dropdown_items: [],
    },
    {
      id: "nav-contact",
      label_en: "Contact",
      label_km: "ទំនាក់ទំនង",
      path: "/contact",
      is_dropdown: false,
      order: 6,
      is_active: true,
      dropdown_items: [],
    },
  ];
}

function normalizeSubItem(item, index, siblings, isNew) {
  const others = new Set(
    siblings.filter((_, i) => i !== index).map((s) => s.id).filter(Boolean)
  );
  const label = String(item.label_en || "").trim();
  const id = makeUniqueId(
    `sub-${slugifyId(label || `item-${index + 1}`)}`,
    others,
    isNew ? "" : item.id
  );
  const orderRaw = Number(item.order);
  return {
    id,
    label_en: label,
    label_km: String(item.label_km || "").trim(),
    path: String(item.path || "").trim(),
    desc_en: String(item.desc_en || "").trim(),
    desc_km: String(item.desc_km || "").trim(),
    icon: String(item.icon || "").trim(),
    order: Number.isFinite(orderRaw) ? orderRaw : index + 1,
  };
}

function normalizeMenuItem(item, index, siblings, isNew) {
  const others = new Set(
    siblings.filter((_, i) => i !== index).map((s) => s.id).filter(Boolean)
  );
  const label = String(item.label_en || "").trim();
  const id = makeUniqueId(
    `nav-${slugifyId(label || `item-${index + 1}`)}`,
    others,
    isNew ? "" : item.id
  );
  const isDropdown = Boolean(item.is_dropdown);
  const orderRaw = Number(item.order);
  const rawSubs = Array.isArray(item.dropdown_items) ? item.dropdown_items : [];
  const dropdown_items = isDropdown
    ? rawSubs
        .map((sub, i) => normalizeSubItem(sub, i, rawSubs, false))
        .sort((a, b) => a.order - b.order)
        .map((sub, i) => ({ ...sub, order: i + 1 }))
    : [];

  return {
    id,
    label_en: label,
    label_km: String(item.label_km || "").trim(),
    path: isDropdown ? String(item.path || "").trim() : String(item.path || "").trim(),
    is_dropdown: isDropdown,
    order: Number.isFinite(orderRaw) ? orderRaw : index + 1,
    is_active: item.is_active !== false,
    dropdown_items,
  };
}

function normalizeMenuList(items) {
  const list = Array.isArray(items) ? items : [];
  return list
    .map((row, i) => normalizeMenuItem(row, i, list, false))
    .sort((a, b) => a.order - b.order)
    .map((row, i) => ({ ...row, order: i + 1 }));
}

function reindexOrders(items) {
  return items.map((row, i) => ({ ...row, order: i + 1 }));
}

/**
 * CMS editor for guest-site header navigation (top-level + dropdown children).
 * Persists to website_contents section=navigation key=main_menu.
 */
export default function NavigationMenuTab({ grouped, onReload }) {
  const { title: titleCls, pageMuted, sectionDivider } = useCmsTheme();
  const { can, isAdmin } = usePermission();
  const canEdit = isAdmin || can("admin.resorts.update");

  const storedItems = useMemo(
    () => normalizeMenuList(parseCmsList(grouped, SECTION, KEY)),
    [grouped]
  );

  const [items, setItems] = useState(storedItems);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [form] = Form.useForm();
  const isDropdownWatch = Form.useWatch("is_dropdown", form);

  useEffect(() => {
    if (!dirty) {
      setItems(storedItems);
    }
  }, [storedItems, dirty]);

  const markDirty = useCallback((next) => {
    setItems(next);
    setDirty(true);
  }, []);

  const persist = useCallback(
    async (nextItems, { successMessage } = {}) => {
      if (!canEdit) {
        message.warning("You do not have permission to update website content.");
        return false;
      }
      const normalized = normalizeMenuList(nextItems);
      setSaving(true);
      try {
        const res = await request(API, "post", {
          section: SECTION,
          key: KEY,
          value: JSON.stringify(normalized),
        });
        if (res?.errors) {
          message.error(res.errors.message || "Could not save navigation menu");
          return false;
        }
        message.success(successMessage || "Navigation menu saved to guest website CMS");
        setItems(normalized);
        setDirty(false);
        onReload?.();
        return true;
      } catch {
        message.error("Could not save navigation menu");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [canEdit, onReload]
  );

  const moveItem = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    markDirty(reindexOrders(next));
  };

  const toggleActive = (index, checked) => {
    const next = items.map((row, i) =>
      i === index ? { ...row, is_active: checked } : row
    );
    markDirty(next);
  };

  const openCreate = () => {
    setEditIndex(null);
    form.resetFields();
    form.setFieldsValue({
      label_en: "",
      label_km: "",
      path: "",
      is_dropdown: false,
      order: items.length + 1,
      is_active: true,
      dropdown_items: [],
    });
    setModalOpen(true);
  };

  const openEdit = (record, index) => {
    setEditIndex(index);
    form.setFieldsValue({
      ...record,
      dropdown_items: Array.isArray(record.dropdown_items)
        ? record.dropdown_items.map((s) => ({ ...s }))
        : [],
    });
    setModalOpen(true);
  };

  const openAddSubItem = (parentIndex) => {
    const parent = items[parentIndex];
    if (!parent) return;
    setEditIndex(parentIndex);
    form.setFieldsValue({
      ...parent,
      is_dropdown: true,
      dropdown_items: [
        ...(Array.isArray(parent.dropdown_items) ? parent.dropdown_items : []),
        {
          label_en: "",
          label_km: "",
          path: "",
          desc_en: "",
          desc_km: "",
          icon: "",
          order: (parent.dropdown_items?.length || 0) + 1,
        },
      ],
    });
    setModalOpen(true);
  };

  const handleDelete = async (index) => {
    const next = reindexOrders(items.filter((_, i) => i !== index));
    await persist(next, { successMessage: "Menu item removed" });
  };

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields();
      const draft = [...items];
      const payload = {
        ...(editIndex !== null ? draft[editIndex] : {}),
        ...values,
        is_dropdown: Boolean(values.is_dropdown),
        is_active: values.is_active !== false,
        dropdown_items: values.is_dropdown ? values.dropdown_items || [] : [],
      };

      if (editIndex === null) {
        draft.push(payload);
      } else {
        draft[editIndex] = payload;
      }

      const normalized = normalizeMenuList(draft);
      markDirty(normalized);
      setModalOpen(false);
      form.resetFields();
      message.info("Menu updated locally — click Save Navigation Changes to publish.");
    } catch {
      /* validation */
    }
  };

  const handleResetDefaults = () => {
    Modal.confirm({
      title: "Reset to Solara defaults?",
      content:
        "This replaces the current menu with Home, Rooms, Sanctuaries, Services (Dining, Spa, Activities, Gallery), About Us, and Contact. You still need to save to publish.",
      okText: "Reset",
      okButtonProps: { danger: true },
      onOk: () => {
        markDirty(getSolaraDefaultMenu());
        message.success("Defaults loaded — click Save Navigation Changes to publish.");
      },
    });
  };

  const columns = [
    {
      title: "Order",
      key: "order",
      width: 110,
      render: (_, __, index) => (
        <Space size={4}>
          <span className="font-mono text-xs text-slate-500 w-5 inline-block text-center">
            {items[index]?.order ?? index + 1}
          </span>
          <Button
            type="text"
            size="small"
            icon={<MdArrowUpward />}
            disabled={!canEdit || index === 0}
            onClick={() => moveItem(index, -1)}
            aria-label="Move up"
          />
          <Button
            type="text"
            size="small"
            icon={<MdArrowDownward />}
            disabled={!canEdit || index === items.length - 1}
            onClick={() => moveItem(index, 1)}
            aria-label="Move down"
          />
        </Space>
      ),
    },
    {
      title: "Label",
      key: "label",
      render: (_, record) => (
        <div className="min-w-0">
          <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
            {record.label_en || "—"}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {record.label_km || "—"}
          </div>
        </div>
      ),
    },
    {
      title: "Path",
      dataIndex: "path",
      key: "path",
      ellipsis: true,
      render: (path, record) =>
        record.is_dropdown && !path ? (
          <span className="text-slate-400 text-xs italic">Parent only</span>
        ) : (
          <code className="text-xs text-emerald-700 dark:text-emerald-400">{path || "—"}</code>
        ),
    },
    {
      title: "Type",
      key: "type",
      width: 130,
      render: (_, record) =>
        record.is_dropdown ? (
          <Tag color="gold">Dropdown</Tag>
        ) : (
          <Tag color="cyan">Direct link</Tag>
        ),
    },
    {
      title: "Sub-items",
      key: "subs",
      width: 90,
      align: "center",
      render: (_, record) =>
        record.is_dropdown ? (
          <Tag className="!m-0">{record.dropdown_items?.length || 0}</Tag>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      title: "Status",
      key: "status",
      width: 110,
      render: (_, record, index) => (
        <Switch
          checkedChildren="Active"
          unCheckedChildren="Hidden"
          checked={record.is_active !== false}
          disabled={!canEdit}
          onChange={(checked) => toggleActive(index, checked)}
          size="small"
        />
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      render: (_, record, index) => (
        <Space wrap size="small">
          <Button
            type="link"
            size="small"
            icon={<MdEdit />}
            disabled={!canEdit}
            onClick={() => openEdit(record, index)}
          >
            Edit
          </Button>
          {record.is_dropdown && (
            <Button
              type="link"
              size="small"
              icon={<MdAdd />}
              disabled={!canEdit}
              onClick={() => openAddSubItem(index)}
            >
              Sub-item
            </Button>
          )}
          <Popconfirm
            title="Delete this menu item?"
            description="Published after save — or immediately if you confirm delete."
            okText="Delete"
            okButtonProps={{ danger: true }}
            disabled={!canEdit}
            onConfirm={() => handleDelete(index)}
          >
            <Button type="link" size="small" danger icon={<MdDelete />} disabled={!canEdit}>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className={`pb-4 mb-1 border-b ${sectionDivider}`}>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0">
            <Typography.Title
              level={5}
              className={`!mb-0 !font-semibold inline-flex items-center gap-2 ${titleCls}`}
            >
              <MdMenu className="opacity-80" aria-hidden />
              Navigation menu
            </Typography.Title>
            <p className={`text-xs mt-1.5 max-w-3xl ${pageMuted}`}>
              Manage top-level header links and dropdown children for the Solara guest site.
              Stored as <code>navigation / main_menu</code>. Changes apply after you save.
            </p>
          </div>
          <Space wrap>
            <Button
              icon={<MdRefresh />}
              disabled={!canEdit || saving}
              onClick={handleResetDefaults}
            >
              Reset to Solara Defaults
            </Button>
            <Button type="dashed" icon={<MdAdd />} disabled={!canEdit} onClick={openCreate}>
              Add menu item
            </Button>
            <Button
              type="primary"
              icon={<MdSave />}
              loading={saving}
              disabled={!canEdit || !dirty}
              onClick={() => persist(items)}
              className="!bg-emerald-600 hover:!bg-emerald-500 !border-emerald-600"
            >
              Save Navigation Changes
            </Button>
          </Space>
        </div>
      </div>

      <section className={`rounded-xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 space-y-1 bg-slate-50/50 dark:bg-slate-900/30`}>
        <Typography.Title level={5} className={`!mb-0 !text-sm !font-semibold ${titleCls}`}>
          Resort name (navbar wordmark)
        </Typography.Title>
        <p className={`text-xs mb-4 ${pageMuted}`}>
          Shown in the guest header logo, mobile top bar, and footer. Stored as{" "}
          <code>brand / name</code> and <code>brand / tagline</code>. Fields pre-fill with what
          guests see today; click Save to publish changes.
        </p>

        <div className="mb-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          {["en", "km"].map((lang) => {
            const { name, tagline } = guestBrandParts(grouped, lang);
            const label = lang === "km" ? "Khmer" : "English";
            return (
              <div
                key={lang}
                className="rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900/60 px-4 py-3"
              >
                <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Live on guest site · {label}
                </p>
                <p
                  className={`font-serif text-lg font-bold text-slate-900 dark:text-slate-100 m-0 ${
                    lang === "en" ? "tracking-[0.18em]" : "tracking-wide"
                  }`}
                >
                  {name}
                </p>
                <p className="text-[9px] uppercase tracking-[0.22em] text-amber-600 dark:text-amber-400 mt-0.5 m-0">
                  {tagline}
                </p>
              </div>
            );
          })}
        </div>

        <CmsBilingualScalarGroup
          section="brand"
          enKey="name"
          kmKey="name_km"
          label="Primary name"
          grouped={grouped}
          onSaved={onReload}
          fallbackEn={GUEST_BRAND_DEFAULTS.name}
          fallbackKm={GUEST_BRAND_DEFAULTS.name_km}
        />
        <CmsBilingualScalarGroup
          section="brand"
          enKey="tagline"
          kmKey="tagline_km"
          label="Tagline under name"
          grouped={grouped}
          onSaved={onReload}
          fallbackEn={GUEST_BRAND_DEFAULTS.tagline}
          fallbackKm={GUEST_BRAND_DEFAULTS.tagline_km}
        />
      </section>

      {dirty && (
        <Alert
          type="warning"
          showIcon
          message="Unsaved navigation changes"
          description="Order, labels, and visibility edits are local until you click Save Navigation Changes."
        />
      )}

      {!canEdit && (
        <Alert
          type="info"
          showIcon
          message="View only"
          description="You need admin.resorts.update permission to edit the navigation menu."
        />
      )}

      <Table
        rowKey={(row) => row.id || `${row.label_en}-${row.order}`}
        columns={columns}
        dataSource={items}
        pagination={false}
        size="middle"
        locale={{
          emptyText:
            "No menu items yet. Add items or reset to Solara defaults, then save.",
        }}
        className="cms-nav-menu-table overflow-x-auto"
        rowClassName={(record) =>
          record.is_active === false ? "opacity-55" : undefined
        }
      />

      <Modal
        title={editIndex === null ? "Add menu item" : "Edit menu item"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleModalOk}
        okText="Apply"
        okButtonProps={{ disabled: !canEdit }}
        width={760}
        destroyOnHidden
        styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
      >
        <Form form={form} layout="vertical" className="mt-2" disabled={!canEdit}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item
              name="label_en"
              label="Label (EN)"
              rules={[{ required: true, message: "English label is required" }]}
            >
              <Input placeholder="e.g. Rooms" />
            </Form.Item>
            <Form.Item
              name="label_km"
              label="Label (KM)"
              rules={[{ required: true, message: "Khmer label is required" }]}
            >
              <Input placeholder="e.g. បន្ទប់ស្នាក់នៅ" />
            </Form.Item>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4">
            <Form.Item name="order" label="Order" rules={[{ required: true }]}>
              <InputNumber className="w-full" min={1} precision={0} />
            </Form.Item>
            <Form.Item
              name="is_dropdown"
              label="Dropdown parent"
              valuePropName="checked"
            >
              <Switch checkedChildren="Yes" unCheckedChildren="No" />
            </Form.Item>
            <Form.Item name="is_active" label="Visible" valuePropName="checked">
              <Switch checkedChildren="Active" unCheckedChildren="Hidden" />
            </Form.Item>
          </div>

          <Form.Item
            name="path"
            label="Path / URL"
            tooltip="Internal path (/rooms) or external https://… Required for direct links."
            rules={[
              {
                validator: async (_, value) => {
                  const dropdown = form.getFieldValue("is_dropdown");
                  const trimmed = String(value || "").trim();
                  if (!dropdown && !trimmed) {
                    throw new Error("Path is required for direct links");
                  }
                  if (
                    trimmed &&
                    !trimmed.startsWith("/") &&
                    !/^https?:\/\//i.test(trimmed)
                  ) {
                    throw new Error("Use a path starting with / or an http(s) URL");
                  }
                },
              },
            ]}
          >
            <Input placeholder={isDropdownWatch ? "Optional parent path" : "/rooms"} />
          </Form.Item>

          {isDropdownWatch && (
            <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Typography.Text strong className="text-sm">
                  Dropdown sub-items
                </Typography.Text>
                <Typography.Text type="secondary" className="text-xs">
                  Icons: {ICON_HINTS.join(", ")}
                </Typography.Text>
              </div>

              <Form.List name="dropdown_items">
                {(fields, { add, remove }) => (
                  <div className="space-y-4">
                    {fields.map((field, idx) => (
                      <div
                        key={field.key}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/40 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <Tag color="gold">Sub-item {idx + 1}</Tag>
                          <Button
                            type="link"
                            danger
                            size="small"
                            icon={<MdDelete />}
                            onClick={() => remove(field.name)}
                          >
                            Remove
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                          <Form.Item
                            name={[field.name, "label_en"]}
                            label="Label (EN)"
                            rules={[{ required: true, message: "English label is required" }]}
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            name={[field.name, "label_km"]}
                            label="Label (KM)"
                            rules={[{ required: true, message: "Khmer label is required" }]}
                          >
                            <Input />
                          </Form.Item>
                        </div>
                        <Form.Item
                          name={[field.name, "path"]}
                          label="Path"
                          rules={[{ required: true, message: "Sub-item path is required" }]}
                        >
                          <Input placeholder="/dining" />
                        </Form.Item>
                        <BilingualField
                          enName={[field.name, "desc_en"]}
                          kmName={[field.name, "desc_km"]}
                          enLabel="Short description"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                          <Form.Item name={[field.name, "icon"]} label="Icon name">
                            <Input placeholder="Utensils" />
                          </Form.Item>
                          <Form.Item name={[field.name, "order"]} label="Order">
                            <InputNumber className="w-full" min={1} precision={0} />
                          </Form.Item>
                        </div>
                        <Form.Item name={[field.name, "id"]} hidden>
                          <Input />
                        </Form.Item>
                      </div>
                    ))}
                    <Button
                      type="dashed"
                      block
                      icon={<MdAdd />}
                      onClick={() =>
                        add({
                          label_en: "",
                          label_km: "",
                          path: "",
                          desc_en: "",
                          desc_km: "",
                          icon: "",
                          order: fields.length + 1,
                        })
                      }
                    >
                      Add sub-item
                    </Button>
                  </div>
                )}
              </Form.List>
            </div>
          )}
        </Form>
      </Modal>
    </div>
  );
}
