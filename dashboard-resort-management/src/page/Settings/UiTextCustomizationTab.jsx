import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Segmented,
  Space,
  Table,
  Tag,
  message,
} from "antd";
import { MdAdd, MdOutlineTranslate, MdRefresh, MdSave, MdUndo } from "react-icons/md";
import { useDarkMode } from "../../util/DarkModeContext";
import usePermission from "../../util/usePermission";
import { createUiTranslationKey, resetUiTranslations, saveUiTranslations } from "../../util/request";
import { useDashboardTranslation } from "../../context/DashboardTranslationContext";

const { Search } = Input;

const CATEGORY_TABS = [
  { value: "all", label: "All" },
  { value: "sidebar", label: "Sidebar & Navigation" },
  { value: "rooms", label: "Room Management" },
  { value: "bookings", label: "Bookings" },
  { value: "billing", label: "Billing & Food" },
  { value: "reports", label: "Reports" },
  { value: "common", label: "Common Buttons" },
];

const CATEGORY_GROUPS = {
  all: null,
  sidebar: ["sidebar"],
  rooms: ["rooms"],
  bookings: ["bookings"],
  billing: ["billing", "restaurant"],
  reports: ["reports"],
  common: ["common"],
};

const KEY_GROUP_PRESETS = ["sidebar", "rooms", "bookings", "billing", "reports", "common", "custom"];

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "customized", label: "Customized Only" },
  { value: "unmodified", label: "Unmodified Defaults" },
];

function slugKeyPart(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .toLowerCase();
}

function buildFullTranslationKey(group, keyInput) {
  const g = slugKeyPart(group).replace(/\./g, "");
  const raw = slugKeyPart(keyInput);
  if (!g || !raw) return "";
  if (raw.startsWith(`${g}.`)) return raw;
  if (raw.includes(".")) return raw;
  return `${g}.${raw}`;
}

function rowsFromByKey(byKey) {
  return Object.values(byKey || {})
    .map((item) => {
      const group = item.key?.includes(".") ? item.key.split(".")[0] : "common";
      return {
        key: item.key,
        group,
        default_text_en: item.default_text_en ?? "",
        custom_text_en: item.custom_text_en ?? "",
        custom_text_km: item.custom_text_km ?? "",
        _baseline_en: item.custom_text_en ?? "",
        _baseline_km: item.custom_text_km ?? "",
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

function isCustomized(row) {
  const en = (row.custom_text_en ?? "").trim();
  const km = (row.custom_text_km ?? "").trim();
  return Boolean(en || km);
}

function rowIsDirty(row) {
  return (
    (row.custom_text_en ?? "") !== (row._baseline_en ?? "") ||
    (row.custom_text_km ?? "") !== (row._baseline_km ?? "")
  );
}

export default function UiTextCustomizationTab() {
  const dark = useDarkMode();
  const { can, isAdmin } = usePermission();
  const canEdit = isAdmin || can("admin.settings.manage") || can("settings.update");
  const { refreshTranslations, byKey, t: dt } = useDashboardTranslation();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState([]);
  const [category, setCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [resettingKey, setResettingKey] = useState(null);
  const [resettingAll, setResettingAll] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);
  const [addForm] = Form.useForm();
  const addGroupWatch = Form.useWatch("group", addForm);
  const addKeySuffixWatch = Form.useWatch("key_suffix", addForm);
  const addCustomGroupWatch = Form.useWatch("custom_group", addForm);

  const addKeyPreview = useMemo(() => {
    const group =
      addGroupWatch === "custom"
        ? slugKeyPart(addCustomGroupWatch).replace(/\./g, "")
        : addGroupWatch;
    return buildFullTranslationKey(group, addKeySuffixWatch) || "group.your_key";
  }, [addGroupWatch, addCustomGroupWatch, addKeySuffixWatch]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await refreshTranslations();
    } catch (err) {
      message.error(err?.message ?? "Unable to load dashboard text dictionary");
    } finally {
      setLoading(false);
    }
  }, [refreshTranslations]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (Object.keys(byKey).length) {
      setRows(rowsFromByKey(byKey));
    }
  }, [byKey]);

  const stats = useMemo(() => {
    const total = rows.length;
    const customized = rows.filter(isCustomized).length;
    return { total, customized, defaults: total - customized };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const groups = CATEGORY_GROUPS[category];
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (groups && !groups.includes(row.group)) return false;
      if (statusFilter === "customized" && !isCustomized(row)) return false;
      if (statusFilter === "unmodified" && (isCustomized(row) || rowIsDirty(row))) return false;
      if (!q) return true;
      const hay = [
        row.key,
        row.default_text_en,
        row.custom_text_en,
        row.custom_text_km,
        row.group,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, category, search, statusFilter]);

  const dirtyRows = useMemo(() => rows.filter(rowIsDirty), [rows]);

  const patchRow = (key, patch) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleSaveAll = async () => {
    if (!canEdit) {
      message.warning("Read-only — you cannot save text changes");
      return;
    }
    if (!dirtyRows.length) {
      message.info("No pending text changes to save");
      return;
    }
    setSaving(true);
    const payload = dirtyRows.map((row) => ({
      key: row.key,
      custom_text_en: row.custom_text_en?.trim() || null,
      custom_text_km: row.custom_text_km?.trim() || null,
    }));
    const res = await saveUiTranslations(payload);
    setSaving(false);
    if (res?.errors) {
      message.error(res.errors?.message ?? "Failed to save text changes");
      return;
    }
    message.success("Dashboard text saved — labels updated across the app");
    await refreshTranslations();
  };

  const handleResetRow = async (rowKey) => {
    if (!canEdit) return;
    setResettingKey(rowKey);
    const res = await resetUiTranslations({ keys: [rowKey] });
    setResettingKey(null);
    if (res?.errors) {
      message.error(res.errors?.message ?? "Could not reset this label");
      return;
    }
    message.success(`Reset "${rowKey}" to system default`);
    await refreshTranslations();
  };

  const handleDiscardUnsaved = () => {
    if (!dirtyRows.length) {
      message.info("No unsaved edits to discard");
      return;
    }
    setRows(rowsFromByKey(byKey));
    message.success("Unsaved text edits discarded");
  };

  const handleCreateKey = async () => {
    if (!canEdit) return;
    let values;
    try {
      values = await addForm.validateFields();
    } catch {
      return;
    }

    const group =
      values.group === "custom"
        ? slugKeyPart(values.custom_group).replace(/\./g, "")
        : values.group;

    if (!group) {
      message.error("Enter a valid group name");
      return;
    }

    const fullKey = buildFullTranslationKey(group, values.key_suffix);
    if (!fullKey || !fullKey.includes(".")) {
      message.error("Enter a valid key suffix (e.g. luxury_suite_title)");
      return;
    }

    setCreatingKey(true);
    const res = await createUiTranslationKey({
      group,
      key: fullKey,
      default_text_en: values.default_text_en?.trim() ?? "",
      custom_text_en: values.custom_text_en?.trim() || null,
      custom_text_km: values.custom_text_km?.trim() || null,
    });
    setCreatingKey(false);

    if (res?.errors) {
      const keyErr = res.errors?.key;
      message.error(
        (Array.isArray(keyErr) ? keyErr[0] : keyErr) ?? res.errors?.message ?? "Could not create translation key",
      );
      return;
    }

    message.success(`Created translation key "${fullKey}"`);
    setAddModalOpen(false);
    addForm.resetFields();
    await refreshTranslations();
  };

  const handleResetAll = async () => {
    if (!canEdit) return;
    const groups = [...new Set(rows.map((r) => r.group))];
    if (!groups.length) return;
    setResettingAll(true);
    const res = await resetUiTranslations({ groups });
    setResettingAll(false);
    if (res?.errors) {
      message.error(res.errors?.message ?? "Could not reset all labels");
      return;
    }
    message.success("All dashboard labels restored to system defaults");
    await refreshTranslations();
  };

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const mutedCls = dark ? "text-gray-400" : "text-[#829AB1]";
  const sectionHdr = `flex items-center gap-2 text-[15px] font-bold mb-4 pb-2 border-b ${
    dark ? "text-gray-200 border-gray-700" : "text-[#102A43] border-[#D9E2EC]"
  }`;

  const columns = [
    {
      title: "Key",
      dataIndex: "key",
      width: 200,
      render: (key, record) => (
        <Space size={6} wrap>
          <code className={`text-xs ${dark ? "text-orange-300" : "text-[#FF6B00]"}`}>{key}</code>
          {isCustomized(record) ? (
            <Tag color="orange" className="!m-0 !text-[11px]">
              Custom
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: "Default English",
      dataIndex: "default_text_en",
      width: 180,
      render: (text) => (
        <span className={`text-sm ${mutedCls}`}>{text}</span>
      ),
    },
    {
      title: "Custom English",
      dataIndex: "custom_text_en",
      render: (text, record) => (
        <Input
          value={text}
          placeholder={record.default_text_en || "Same as default"}
          disabled={!canEdit || loading}
          onChange={(e) => patchRow(record.key, { custom_text_en: e.target.value })}
          className={dark ? "" : ""}
        />
      ),
    },
    {
      title: "Custom Khmer",
      dataIndex: "custom_text_km",
      render: (text, record) => (
        <Input
          value={text}
          placeholder="អក្សរខ្មែរ (ជម្រើស)"
          disabled={!canEdit || loading}
          onChange={(e) => patchRow(record.key, { custom_text_km: e.target.value })}
        />
      ),
    },
    {
      title: "Action",
      key: "action",
      width: 150,
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          disabled={!canEdit || (!isCustomized(record) && !rowIsDirty(record))}
          loading={resettingKey === record.key}
          onClick={() => handleResetRow(record.key)}
          icon={<MdRefresh size={14} />}
        >
          Reset
        </Button>
      ),
    },
  ];

  return (
    <div className={`rounded-xl border shadow-sm p-5 ${card}`}>
      <div className={sectionHdr}>
        <MdOutlineTranslate size={16} className={dark ? "text-orange-400" : "text-[#FF6B00]"} />
        Dashboard Text Customization (កែប្រែអក្សរលើផ្ទាំង Dashboard)
      </div>

      {!canEdit && !loading && (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-sm ${
            dark
              ? "border-amber-700/50 bg-amber-950/30 text-amber-200"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          Read-only view — you need <strong>settings.update</strong> or{" "}
          <strong>admin.settings.manage</strong> to edit labels.
        </div>
      )}

      <div className="flex flex-col gap-4 mb-4">
        <Segmented
          options={CATEGORY_TABS}
          value={category}
          onChange={setCategory}
          className="!flex-wrap"
        />
        <Segmented
          options={STATUS_FILTERS}
          value={statusFilter}
          onChange={setStatusFilter}
          className="!flex-wrap"
        />
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <Search
            allowClear
            placeholder="Search key, default English, custom English, or Khmer…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onSearch={setSearch}
            className="max-w-md"
          />
          <Space wrap size="middle">
            {canEdit ? (
              <Button
                type="default"
                icon={<MdAdd size={16} />}
                onClick={() => setAddModalOpen(true)}
                disabled={loading}
              >
                Add New Translation Key (បន្ថែម Key ថ្មី)
              </Button>
            ) : null}
            <Badge
              count={stats.customized}
              overflowCount={999}
              color="#FF6B00"
              title="Customized"
            >
              <span className={`text-sm px-2 ${titleCls}`}>
                Customized: <strong>{stats.customized}</strong>
              </span>
            </Badge>
            <span className={`text-sm ${mutedCls}`}>
              Defaults: <strong className={titleCls}>{stats.defaults}</strong> / {stats.total} keys
            </span>
          </Space>
        </div>
      </div>

      <Table
        rowKey="key"
        size="middle"
        loading={loading}
        columns={columns}
        dataSource={filteredRows}
        pagination={{ pageSize: 15, showSizeChanger: true, showTotal: (t) => `${t} labels` }}
        rowClassName={(record) => {
          if (rowIsDirty(record)) {
            return dark ? "bg-amber-950/35" : "bg-amber-50";
          }
          if (isCustomized(record)) {
            return dark ? "bg-orange-950/20" : "bg-orange-50/80";
          }
          return "";
        }}
        scroll={{ x: 960 }}
      />

      <div
        className={`mt-5 pt-4 border-t flex flex-col sm:flex-row gap-3 sm:justify-end ${
          dark ? "border-gray-700" : "border-[#D9E2EC]"
        }`}
      >
        <Button
          disabled={!canEdit || !dirtyRows.length}
          onClick={handleDiscardUnsaved}
          icon={<MdUndo size={16} />}
        >
          Discard Unsaved
        </Button>
        <Popconfirm
          title="Reset all customized labels?"
          description="Every row will return to the original system English defaults."
          onConfirm={handleResetAll}
          okText="Reset all"
          cancelText="Cancel"
          disabled={!canEdit || stats.customized === 0}
        >
          <Button
            danger
            disabled={!canEdit || stats.customized === 0}
            loading={resettingAll}
            icon={<MdRefresh size={16} />}
          >
            Reset All to System Defaults
          </Button>
        </Popconfirm>
        <Button
          type="primary"
          disabled={!canEdit || !dirtyRows.length}
          loading={saving}
          onClick={handleSaveAll}
          icon={<MdSave size={16} />}
          className="!bg-[#FF6B00] hover:!bg-[#e05e00]"
        >
          {dt("common.save", "Save All Text Changes")}
          {dirtyRows.length ? ` (${dirtyRows.length})` : ""}
        </Button>
      </div>

      <Modal
        title="Add New Translation Key"
        open={addModalOpen}
        onCancel={() => {
          setAddModalOpen(false);
          addForm.resetFields();
        }}
        onOk={handleCreateKey}
        confirmLoading={creatingKey}
        okText="Create Key"
        destroyOnClose
        width={560}
      >
        <Form
          form={addForm}
          layout="vertical"
          initialValues={{ group: "custom" }}
          className="mt-2"
        >
          <Form.Item
            name="group"
            label="Group"
            rules={[{ required: true, message: "Select or enter a group" }]}
          >
            <Select
              options={KEY_GROUP_PRESETS.map((g) => ({ value: g, label: g }))}
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          {addGroupWatch === "custom" ? (
            <Form.Item
              name="custom_group"
              label="Custom group name"
              rules={[{ required: true, message: "Enter a group slug (e.g. marketing)" }]}
            >
              <Input placeholder="e.g. marketing, spa, custom" />
            </Form.Item>
          ) : null}
          <Form.Item
            name="key_suffix"
            label="Key"
            rules={[{ required: true, message: "Enter a key suffix" }]}
            extra={addGroupWatch ? `Full key: ${addKeyPreview}` : null}
          >
            <Input placeholder="e.g. luxury_suite_title or rooms.luxury_suite_title" />
          </Form.Item>
          <Form.Item
            name="default_text_en"
            label="Default English"
            rules={[{ required: true, message: "Default English text is required" }]}
          >
            <Input placeholder="System default label shown when no custom text is set" />
          </Form.Item>
          <Form.Item name="custom_text_en" label="Custom English (optional)">
            <Input placeholder="Override English label" />
          </Form.Item>
          <Form.Item name="custom_text_km" label="Custom Khmer (optional)">
            <Input placeholder="អក្សរខ្មែរ" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}