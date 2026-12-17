import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Typography,
  Upload,
  message,
} from "antd";
import { MdAdd, MdDelete, MdEdit, MdOpenInNew, MdSave, MdUpload } from "react-icons/md";
import axios from "axios";
import { tableActionClass } from "../Room/roomHelpers.js";
import { request } from "../../util/request";
import config from "../../util/config";
import { getToken as getAdminToken } from "../../util/auth";
import { useDarkMode } from "../../util/DarkModeContext";
import { resolveGuestSiteUrl } from "../../util/resolveGuestSiteUrl";

const API = "admin/website-content";
const CMS_SECTION = "activities";
const CMS_KEY = "items";
const MAX_ACTIVITY_IMAGE_BYTES = 5 * 1024 * 1024;
const ACTIVITY_IMAGE_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
const ALLOWED_ACTIVITY_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function uploadActivityImage(assetKey, file) {
  const fd = new FormData();
  fd.append("section", CMS_SECTION);
  fd.append("key", assetKey);
  fd.append("image", file);
  await axios.post(config.base_url + API, fd, {
    headers: {
      "Content-Type": "multipart/form-data",
      ...(getAdminToken() ? { Authorization: `Bearer ${getAdminToken()}` } : {}),
    },
    timeout: 0,
  });
  const res = await request(API, "get");
  const row = res?.data?.[CMS_SECTION]?.[assetKey];
  return row?.image_url || "";
}

const ACTIVITY_CATEGORIES = [
  "Ocean & Water",
  "Wellness & Spa",
  "Culture & Culinary",
  "Expedition",
];

const CATEGORY_KM = {
  "Ocean & Water": "សមុទ្រ & ទឹក",
  "Wellness & Spa": "សុខុមាលភាព & ស្ប៉ា",
  "Culture & Culinary": "វប្បធម៌ & ម្ហូបអាហារ",
  Expedition: "ដំណើរផ្សងព្រេង",
};

const EMPTY_ACTIVITY = {
  id: "",
  title: "",
  title_km: "",
  category: "Ocean & Water",
  category_km: CATEGORY_KM["Ocean & Water"],
  duration: "",
  duration_km: "",
  pricePerPerson: 0,
  description: "",
  description_km: "",
  image: "",
  schedule: "",
  schedule_km: "",
};

function parseActivitiesItems(grouped) {
  const raw = grouped?.[CMS_SECTION]?.[CMS_KEY]?.value;
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function slugify(text) {
  return String(text || "activity")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function makeUniqueId(title, existingIds, currentId) {
  if (currentId && !existingIds.has(currentId)) return currentId;
  const base = `act-${slugify(title) || "experience"}`;
  let id = base;
  let n = 2;
  while (existingIds.has(id)) {
    id = `${base}-${n++}`;
  }
  return id;
}

function normalizeActivity(item, index, allItems, isNew) {
  const others = new Set(
    allItems
      .filter((_, i) => i !== index)
      .map((a) => a.id)
      .filter(Boolean)
  );
  const category = ACTIVITY_CATEGORIES.includes(item.category)
    ? item.category
    : "Ocean & Water";
  const title = String(item.title || "").trim();
  const id = makeUniqueId(title, others, isNew ? "" : item.id);
  const priceRaw = Number(item.pricePerPerson ?? item.price);
  const price = Number.isFinite(priceRaw) && priceRaw >= 0 ? priceRaw : 0;

  return {
    id,
    title,
    title_km: String(item.title_km || "").trim(),
    category,
    category_km: String(item.category_km || CATEGORY_KM[category] || "").trim(),
    duration: String(item.duration || "").trim(),
    duration_km: String(item.duration_km || "").trim(),
    price,
    pricePerPerson: price,
    description: String(item.description || "").trim(),
    description_km: String(item.description_km || "").trim(),
    image: String(item.image || "").trim(),
    schedule: String(item.schedule || "").trim(),
    schedule_km: String(item.schedule_km || "").trim(),
  };
}

export default function Manage_SolaraActivities() {
  const dark = useDarkMode();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [form] = Form.useForm();
  const imageUrl = Form.useWatch("image", form);

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const text = dark ? "text-gray-100" : "text-[#102A43]";
  const muted = dark ? "text-gray-400" : "text-[#829AB1]";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await request(API, "get");
      const grouped = res?.data ?? {};
      setItems(parseActivitiesItems(grouped));
      setLastUpdatedAt(grouped?.[CMS_SECTION]?.[CMS_KEY]?.updated_at ?? null);
    } catch {
      message.error("Failed to load Solara activities.");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveAll = async (nextItems) => {
    const normalized = nextItems.map((row, i) =>
      normalizeActivity(row, i, nextItems, false)
    );
    setSaving(true);
    try {
      const payload = {
        section: CMS_SECTION,
        key: CMS_KEY,
        value: JSON.stringify(normalized),
      };
      if (lastUpdatedAt) {
        payload.last_updated_at = lastUpdatedAt;
      }
      const res = await request(API, "post", payload);
      if (res?.status === 409) {
        message.error("Data conflict: Another admin updated the content. Please reload.");
        return false;
      }
      if (res?.errors) {
        message.error("Failed to save activities.");
        return false;
      }
      const savedStamp = res?.data?.updated_at;
      if (savedStamp) {
        setLastUpdatedAt(savedStamp);
      }
      setItems(normalized);
      message.success("Activities saved. They will appear on the Solara guest site.");
      return true;
    } catch (err) {
      if (err?.response?.status === 409) {
        message.error("Data conflict: Another admin updated the content. Please reload.");
        return false;
      }
      message.error("Failed to save activities.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    setEditIndex(null);
    form.setFieldsValue({ ...EMPTY_ACTIVITY });
    setModalOpen(true);
  };

  const openEdit = (record, index) => {
    setEditIndex(index);
    form.setFieldsValue({ ...record });
    setModalOpen(true);
  };

  const handleDelete = (index) => {
    Modal.confirm({
      title: "Delete this activity?",
      content: "It will be removed from the Solara /activities page after you save.",
      okText: "Delete",
      okButtonProps: { danger: true },
      onOk: async () => {
        const next = items.filter((_, i) => i !== index);
        await saveAll(next);
      },
    });
  };

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields();
      const draft = [...items];
      if (editIndex === null) {
        draft.push(values);
      } else {
        draft[editIndex] = { ...draft[editIndex], ...values };
      }
      const normalized = draft.map((row, i) =>
        normalizeActivity(row, i, draft, editIndex === null && i === draft.length - 1)
      );
      const ok = await saveAll(normalized);
      if (ok) {
        setModalOpen(false);
        form.resetFields();
      }
    } catch {
      /* validation */
    }
  };

  const onCategoryChange = (category) => {
    form.setFieldsValue({
      category,
      category_km: CATEGORY_KM[category] || form.getFieldValue("category_km"),
    });
  };

  const validateActivityImageFile = (file) => {
    if (!file) return false;
    const type = String(file.type || "").toLowerCase();
    if (!ALLOWED_ACTIVITY_IMAGE_TYPES.has(type)) {
      message.error("Only JPG, PNG, or WebP images are allowed.");
      return false;
    }
    if (file.size > MAX_ACTIVITY_IMAGE_BYTES) {
      message.error("Image must be 5MB or smaller.");
      return false;
    }
    return true;
  };

  const handleActivityImageUpload = async (file) => {
    if (!validateActivityImageFile(file)) return Upload.LIST_IGNORE;
    const values = form.getFieldsValue();
    const title = values.title || "activity";
    const tempId = values.id?.trim() || slugify(title) || `new-${Date.now()}`;
    const assetKey = `asset_${tempId}`;
    setImageUploading(true);
    try {
      const url = await uploadActivityImage(assetKey, file);
      if (!url) {
        message.error("Upload succeeded but no public URL was returned.");
        return Upload.LIST_IGNORE;
      }
      form.setFieldsValue({ image: url });
      form.validateFields(["image"]).catch(() => {});
      message.success("Activity image uploaded.");
    } catch (err) {
      const msg =
        err?.response?.data?.message ??
        err?.response?.data?.errors?.image?.[0] ??
        "Image upload failed.";
      message.error(msg);
    } finally {
      setImageUploading(false);
    }
    return false;
  };

  const clearActivityImage = () => {
    form.setFieldsValue({ image: "" });
    form.validateFields(["image"]).catch(() => {});
  };

  // antd passes a page-relative `index` to render(); resolve the real position in `items` by id
  // so Edit/Delete hit the right activity on page 2+.
  const columns = useMemo(
    () => [
      {
        title: "Image",
        dataIndex: "image",
        width: 95,
        align: "center",
        render: (url) =>
          url ? (
            <img
              src={url}
              alt=""
              className={`w-12 h-12 rounded-lg object-cover border shadow-sm mx-auto ${
                dark ? "border-gray-700" : "border-gray-200"
              }`}
            />
          ) : (
            <span className={muted}>—</span>
          ),
      },
      {
        title: "Title (EN)",
        dataIndex: "title",
        ellipsis: true,
        // antd has no `minWidth` column prop; apply it to header + cells directly.
        onHeaderCell: () => ({ style: { minWidth: 220 } }),
        onCell: () => ({ style: { minWidth: 220 } }),
      },
      { title: "Category", dataIndex: "category", width: 160 },
      {
        title: "Price / person",
        dataIndex: "pricePerPerson",
        width: 130,
        render: (v) => `$${Number(v || 0).toFixed(0)}`,
      },
      { title: "Duration", dataIndex: "duration", width: 140 },
      {
        title: "Actions",
        key: "actions",
        width: 160,
        align: "center",
        render: (_, record) => {
          const index = items.findIndex((row) => row.id === record.id);
          return (
            <div className="flex items-center justify-center gap-1.5 flex-nowrap">
              <Button
                type="text"
                className={tableActionClass(dark, "edit")}
                onClick={() => openEdit(record, index)}
              >
                <MdEdit size={14} /> Edit
              </Button>
              <Button
                type="text"
                className={tableActionClass(dark, "danger")}
                onClick={() => handleDelete(index)}
              >
                <MdDelete size={14} /> Delete
              </Button>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [muted, dark, items]
  );
  const guestPreviewUrl = `${resolveGuestSiteUrl()}/activities`;

  return (
    <div className="w-full p-4 md:p-6 space-y-4">
      <div className={`rounded-xl border p-5 md:p-6 ${card}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
          <div>
            <Typography.Title level={4} className={`!mb-1 ${text}`}>
              Solara Activities (Guest Site)
            </Typography.Title>
            <Typography.Paragraph className={`!mb-0 ${muted}`}>
              Manage experiences shown on{" "}
              <strong className={text}>solara-resort → /activities</strong>. Content is stored as
              CMS JSON (<code>activities / items</code>). This does not include activity bookings.
            </Typography.Paragraph>
          </div>
          <Space wrap>
            <Button
              icon={<MdOpenInNew />}
              href={`${guestPreviewUrl}/activities`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Preview guest page
            </Button>
            <Button type="primary" icon={<MdAdd />} onClick={openCreate}>
              Add activity
            </Button>
          </Space>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Spin size="large" />
          </div>
        ) : (
          <Table
            rowKey="id"
            dataSource={items}
            columns={columns}
            pagination={{ pageSize: 10 }}
            scroll={{ x: 920 }}
            className="[&_.ant-table-thead_th]:!font-semibold [&_.ant-table-thead_th]:!whitespace-nowrap"
            locale={{
              emptyText: "No activities yet. Add one to show on the Solara activities page.",
            }}
          />
        )}

        {items.length > 0 && !loading && (
          <div className="mt-4 flex justify-end">
            <Button
              type="primary"
              icon={<MdSave />}
              loading={saving}
              onClick={() => saveAll(items)}
            >
              Save all
            </Button>
          </div>
        )}
      </div>

      <Modal
        title={editIndex === null ? "Add activity" : "Edit activity"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleModalOk}
        okText="Save"
        confirmLoading={saving}
        width={720}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-2">
          <Form.Item name="id" label="Activity ID" tooltip="Auto-generated from title if empty">
            <Input placeholder="e.g. act-catamaran-sunset" />
          </Form.Item>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item
              name="title"
              label="Title (English)"
              rules={[{ required: true, message: "Title is required" }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="title_km" label="Title (Khmer)">
              <Input />
            </Form.Item>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item
              name="category"
              label="Category (English)"
              rules={[{ required: true }]}
            >
              <Select options={ACTIVITY_CATEGORIES.map((c) => ({ value: c, label: c }))} onChange={onCategoryChange} />
            </Form.Item>
            <Form.Item name="category_km" label="Category (Khmer)">
              <Input />
            </Form.Item>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item name="duration" label="Duration (English)" rules={[{ required: true }]}>
              <Input placeholder="e.g. 3.5 Hours" />
            </Form.Item>
            <Form.Item name="duration_km" label="Duration (Khmer)">
              <Input />
            </Form.Item>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item name="schedule" label="Schedule (English)" rules={[{ required: true }]}>
              <Input placeholder="e.g. Daily at 4:30 PM" />
            </Form.Item>
            <Form.Item name="schedule_km" label="Schedule (Khmer)">
              <Input />
            </Form.Item>
          </div>

          <Form.Item
            name="pricePerPerson"
            label="Price per person (USD)"
            rules={[{ required: true, type: "number", min: 0 }]}
          >
            <InputNumber className="w-full" min={0} precision={2} />
          </Form.Item>

          <Form.Item
            label="Activity image"
            required
            tooltip="Upload a cover image for this experience (max 5MB). Stored in CMS and linked in the activities JSON."
          >
            <div className="space-y-3">
              {imageUrl ? (
                <div
                  className={`relative rounded-xl overflow-hidden border ${
                    dark ? "border-gray-600 bg-gray-900/40" : "border-[#D9E2EC] bg-slate-50"
                  }`}
                >
                  <img
                    src={imageUrl}
                    alt=""
                    className="w-full max-h-48 object-cover"
                  />
                </div>
              ) : (
                <Upload.Dragger
                  name="activityImage"
                  showUploadList={false}
                  accept={ACTIVITY_IMAGE_ACCEPT}
                  multiple={false}
                  disabled={imageUploading}
                  beforeUpload={handleActivityImageUpload}
                  className={
                    dark
                      ? "[&_.ant-upload]:!bg-gray-900/50 [&_.ant-upload]:!border-gray-600"
                      : ""
                  }
                >
                  <p className="ant-upload-drag-icon flex justify-center text-[#C9A227]">
                    <MdUpload size={28} />
                  </p>
                  <p className={`ant-upload-text text-sm ${text}`}>
                    Click or drag an image here
                  </p>
                  <p className={`ant-upload-hint text-xs ${muted}`}>
                    JPG, PNG, or WebP · max 5MB
                  </p>
                </Upload.Dragger>
              )}
              <div className="flex flex-wrap gap-2">
                {imageUrl ? (
                  <>
                    <Upload
                      showUploadList={false}
                      accept={ACTIVITY_IMAGE_ACCEPT}
                      beforeUpload={handleActivityImageUpload}
                      disabled={imageUploading}
                    >
                      <Button icon={<MdUpload />} loading={imageUploading} size="small">
                        Replace image
                      </Button>
                    </Upload>
                    <Button
                      size="small"
                      danger
                      icon={<MdDelete />}
                      onClick={clearActivityImage}
                      disabled={imageUploading}
                    >
                      Remove
                    </Button>
                  </>
                ) : null}
              </div>
              <Form.Item
                name="image"
                noStyle
                rules={[{ required: true, message: "Upload an activity image" }]}
              >
                <Input type="hidden" className="!hidden" tabIndex={-1} aria-hidden />
              </Form.Item>
            </div>
          </Form.Item>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item
              name="description"
              label="Description (English)"
              rules={[{ required: true }]}
            >
              <Input.TextArea rows={3} />
            </Form.Item>
            <Form.Item name="description_km" label="Description (Khmer)">
              <Input.TextArea rows={3} />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
