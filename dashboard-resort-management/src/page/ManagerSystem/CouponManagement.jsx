import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import { MdAdd, MdDelete, MdEdit } from "react-icons/md";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { request } from "../../util/request";
import { useDarkMode } from "../../util/DarkModeContext";
import { tableActionClass } from "../Room/roomHelpers.js";
import { asList } from "../../util/asList";
import useCatalogData from "../../hooks/useCatalogData";
import EmailCampaignCard from "./EmailCampaignCard";
import { refreshCatalogAfterMutation } from "../../store/CatalogStore";

const API = "admin/coupons";
const COUPON_TZ = "Asia/Phnom_Penh";

dayjs.extend(utc);
dayjs.extend(timezone);

function toResortDayjs(iso) {
  if (!iso) return null;
  return dayjs(iso).tz(COUPON_TZ);
}

function formatResortDateTime(iso) {
  return toResortDayjs(iso)?.format("YYYY-MM-DD HH:mm") ?? "—";
}

function serializeResortDateTime(value) {
  if (!value) return null;
  return dayjs(value).tz(COUPON_TZ, true).format("YYYY-MM-DD HH:mm:ss");
}

const SCOPE_LABELS = {
  all: "All",
  rooms: "Rooms",
  restaurant: "Restaurant",
};

const EMPTY = {
  code: "",
  type: "percent",
  value: 10,
  min_order: 0,
  max_discount_amount: null,
  usage_limit: null,
  usage_per_user_limit: 1,
  applicable_to: "all",
  branch_id: null,
  status: "active",
  start_date: null,
  expires_at: null,
};

function mapRow(row) {
  return {
    ...row,
    branch_name: row.branch?.name ?? "—",
  };
}

export default function CouponManagement() {
  const dark = useDarkMode();
  const { branches } = useCatalogData();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const text = dark ? "text-gray-100" : "text-[#102A43]";
  const muted = dark ? "text-gray-400" : "text-[#829AB1]";

  const branchOptions = useMemo(
    () =>
      asList(branches).map((b) => ({
        value: b.id,
        label: b.name || `Branch #${b.id}`,
      })),
    [branches]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await request(API, "get");
      if (res?.errors) throw new Error(res.errors.message);
      setRows(asList(res?.data).map(mapRow));
    } catch {
      message.error("Failed to load coupons.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    form.setFieldsValue({
      ...EMPTY,
      start_date: null,
      expires_at: null,
    });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    form.setFieldsValue({
      code: row.code,
      type: row.type,
      value: Number(row.value),
      min_order: Number(row.min_order ?? 0),
      max_discount_amount: row.max_discount_amount != null ? Number(row.max_discount_amount) : null,
      usage_limit: row.usage_limit,
      usage_per_user_limit: row.usage_per_user_limit ?? 1,
      applicable_to: row.applicable_to ?? "all",
      branch_id: row.branch_id ?? null,
      status: row.status ?? "active",
      start_date: toResortDayjs(row.start_date),
      expires_at: toResortDayjs(row.expires_at),
    });
    setModalOpen(true);
  };

  const handleDelete = async (row) => {
    try {
      const res = await request(`${API}/${row.id}`, "delete");
      if (res?.errors) throw new Error(res.errors.message);
      message.success("Coupon deleted.");
      load();
      refreshCatalogAfterMutation();
    } catch (err) {
      message.error(err?.message || "Unable to delete coupon.");
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        code: values.code,
        type: values.type,
        value: values.value,
        min_order: values.min_order ?? 0,
        max_discount_amount: values.max_discount_amount,
        usage_limit: values.usage_limit,
        usage_per_user_limit: values.usage_per_user_limit ?? 1,
        applicable_to: values.applicable_to,
        branch_id: values.branch_id || null,
        status: values.status,
        start_date: serializeResortDateTime(values.start_date),
        expires_at: serializeResortDateTime(values.expires_at),
      };

      setSaving(true);
      const res = editing?.id
        ? await request(`${API}/${editing.id}`, "put", payload)
        : await request(API, "post", payload);
      if (res?.errors) throw new Error(res.errors.message);
      message.success(editing?.id ? "Coupon updated." : "Coupon created.");
      setModalOpen(false);
      load();
      refreshCatalogAfterMutation();
    } catch (err) {
      if (err?.errorFields) return;
      message.error(err?.message || "Could not save coupon.");
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { title: "Code", dataIndex: "code", key: "code", render: (v) => <span className="font-mono font-semibold">{v}</span> },
    {
      title: "Type",
      dataIndex: "type",
      key: "type",
      render: (t, r) => (t === "percent" ? `${r.value}%` : `$${Number(r.value).toFixed(2)}`),
    },
    {
      title: "Scope",
      dataIndex: "applicable_to",
      key: "scope",
      render: (v) => SCOPE_LABELS[v] || v,
    },
    { title: "Branch", dataIndex: "branch_name", key: "branch" },
    {
      title: "Min / Cap",
      key: "limits",
      render: (_, r) => (
        <span className="text-xs">
          min ${Number(r.min_order ?? 0).toFixed(0)}
          {r.max_discount_amount != null ? ` · cap $${Number(r.max_discount_amount).toFixed(0)}` : ""}
        </span>
      ),
    },
    {
      title: "Usage",
      key: "usage",
      render: (_, r) => (
        <span>
          {r.used_count ?? 0}
          {r.usage_limit != null ? ` / ${r.usage_limit}` : " / ∞"}
        </span>
      ),
    },
    {
      title: "Active window (UTC+7)",
      key: "window",
      render: (_, r) => (
        <span className="text-xs block">
          {r.start_date ? formatResortDateTime(r.start_date) : "—"}
          {" → "}
          {r.expires_at ? formatResortDateTime(r.expires_at) : "—"}
        </span>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s) => (
        <Tag color={s === "active" ? "green" : "default"}>{s === "active" ? "Active" : "Inactive"}</Tag>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      render: (_, row) => (
        <Space size={4}>
          <Button type="text" className={tableActionClass(dark, "edit")} onClick={() => openEdit(row)}>
            <MdEdit />
          </Button>
          <Button type="text" className={tableActionClass(dark, "danger")} onClick={() => handleDelete(row)}>
            <MdDelete />
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <>
    <EmailCampaignCard coupons={rows} />
    <div className={`p-4 md:p-6 border rounded-xl ${card}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <Typography.Title level={4} className={`!mb-0 ${text}`}>
            Coupon & Voucher Engine
          </Typography.Title>
          <p className={`text-sm ${muted}`}>Room stays, restaurant dining, branch-scoped promos, and usage caps.</p>
        </div>
        <Button type="primary" icon={<MdAdd />} onClick={openCreate}>
          New coupon
        </Button>
      </div>

      <Spin spinning={loading}>
        <Table rowKey="id" columns={columns} dataSource={rows} pagination={{ pageSize: 10 }} scroll={{ x: 960 }} />
      </Spin>

      <Modal
        title={editing ? "Edit coupon" : "Create coupon"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        confirmLoading={saving}
        width={640}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-2">
          <Form.Item name="code" label="Promo code" rules={[{ required: true, message: "Code is required" }]}>
            <Input placeholder="STAY20" />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="type" label="Discount type" rules={[{ required: true }]}>
              <Radio.Group>
                <Radio value="percent">Percent (%)</Radio>
                <Radio value="fixed">Fixed ($)</Radio>
              </Radio.Group>
            </Form.Item>
            <Form.Item name="value" label="Value" rules={[{ required: true }]}>
              <InputNumber min={0} className="w-full" />
            </Form.Item>
          </div>
          <Form.Item name="applicable_to" label="Scope">
            <Radio.Group>
              <Radio value="all">All</Radio>
              <Radio value="rooms">Rooms only</Radio>
              <Radio value="restaurant">Restaurant only</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="branch_id" label="Branch (optional)">
            <Select allowClear placeholder="All branches" options={branchOptions} />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="min_order" label="Minimum order (USD)">
              <InputNumber min={0} className="w-full" />
            </Form.Item>
            <Form.Item name="max_discount_amount" label="Max discount cap (USD)">
              <InputNumber min={0} className="w-full" placeholder="Percent coupons only" />
            </Form.Item>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="usage_limit" label="Total usage limit">
              <InputNumber min={1} className="w-full" placeholder="Unlimited" />
            </Form.Item>
            <Form.Item name="usage_per_user_limit" label="Per guest limit">
              <InputNumber min={1} className="w-full" />
            </Form.Item>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Form.Item name="start_date" label="Starts (Cambodia, UTC+7)">
              <DatePicker
                showTime={{ format: "HH:mm" }}
                format="YYYY-MM-DD HH:mm"
                className="w-full"
              />
            </Form.Item>
            <Form.Item
              name="expires_at"
              label="Expires (Cambodia, UTC+7)"
              dependencies={["start_date"]}
              rules={[
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    const start = getFieldValue("start_date");
                    if (!value || !start || value.isAfter(start)) {
                      return Promise.resolve();
                    }
                    return Promise.reject(new Error("Expiration must be after start."));
                  },
                }),
              ]}
            >
              <DatePicker
                showTime={{ format: "HH:mm" }}
                format="YYYY-MM-DD HH:mm"
                className="w-full"
              />
            </Form.Item>
          </div>
          <Form.Item name="status" label="Status">
            <Radio.Group>
              <Radio value="active">Active</Radio>
              <Radio value="inactive">Inactive</Radio>
            </Radio.Group>
          </Form.Item>
        </Form>
      </Modal>
    </div>
    </>
  );
}
