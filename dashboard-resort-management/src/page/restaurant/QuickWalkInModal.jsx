import { useEffect, useMemo, useState } from "react";
import { Form, Input, InputNumber, Modal, Radio, Select, message } from "antd";
import dayjs from "dayjs";
import { request } from "../../util/request";
import { withBranchScope } from "../../util/withBranchScope";

const { Option } = Select;

const ACTIVE = new Set(["pending", "confirmed", "seated"]);

function reservationTableId(row) {
  return row?.restaurant_table_id ?? row?.table?.id ?? null;
}

/** Table has no overlapping active reservation in the next 2 hours from now. */
export function vacantTablesForWalkIn(tables, reservations, { branchId } = {}) {
  const now = dayjs();
  const windowEnd = now.add(2, "hour");

  return (tables ?? []).filter((t) => {
    if (branchId != null && t.branch_id != null && Number(t.branch_id) !== Number(branchId)) {
      return false;
    }
    if (t.status && t.status !== "available") return false;

    const occupied = (reservations ?? []).some((r) => {
      if (!ACTIVE.has(String(r.status || "").toLowerCase())) return false;
      if (Number(reservationTableId(r)) !== Number(t.id)) return false;
      const start = dayjs(r.reserved_at);
      if (!start.isValid()) return false;
      const end = start.add(2, "hour");
      return start.isBefore(windowEnd) && end.isAfter(now);
    });
    return !occupied;
  });
}

export default function QuickWalkInModal({
  open,
  onClose,
  onSaved,
  tables,
  reservations,
  selectedBranchId,
  dark,
}) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const vacant = useMemo(
    () => vacantTablesForWalkIn(tables, reservations, { branchId: selectedBranchId }),
    [tables, reservations, selectedBranchId],
  );

  useEffect(() => {
    if (!open) {
      form.resetFields();
      return;
    }
    form.setFieldsValue({
      status: "seated",
      guests: 2,
      restaurant_table_id: vacant[0]?.id ?? undefined,
    });
  }, [open, form, vacant]);

  const submit = async () => {
    try {
      const values = await form.validateFields();
      const guestName = String(values.guest_name || "").trim();
      if (!guestName) {
        message.warning("Enter guest name or room number");
        return;
      }

      const roomNote = values.room_number?.trim();
      const noteParts = ["Walk-in", roomNote ? `Room ${roomNote}` : null].filter(Boolean);

      setSaving(true);
      const payload = {
        branch_id: selectedBranchId ?? undefined,
        restaurant_table_id: values.restaurant_table_id,
        reserved_at: dayjs().format("YYYY-MM-DD HH:mm:ss"),
        guests: values.guests,
        guest_name: guestName,
        status: values.status || "seated",
        note: noteParts.join(" · "),
      };

      const url = withBranchScope("admin/table-reservations", selectedBranchId);
      const res = await request(url, "post", payload);
      setSaving(false);

      if (res?.errors) {
        const msg = res.errors?.message || Object.values(res.errors || {})[0]?.[0] || "Could not seat walk-in";
        message.error(msg);
        return;
      }

      message.success("Walk-in seated");
      onSaved?.();
      onClose?.();
    } catch {
      setSaving(false);
    }
  };

  const labelCls = dark ? "text-gray-300" : "text-[#486581]";

  return (
    <Modal
      title="Quick Walk-In / ចុះឈ្មោះភ្ញៀវផ្ទាល់"
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText="Seat guest"
      confirmLoading={saving}
      destroyOnHidden
      centered
      width={440}
    >
      <p className={`text-sm mb-4 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
        Assign a vacant table for the next 2 hours. Only tables with no current conflict are listed.
      </p>
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item
          name="guest_name"
          label={<span className={labelCls}>Guest name</span>}
          rules={[{ required: true, message: "Required" }]}
        >
          <Input placeholder="Name or in-house guest" />
        </Form.Item>
        <Form.Item name="room_number" label={<span className={labelCls}>Room number (optional)</span>}>
          <Input placeholder="e.g. 204" />
        </Form.Item>
        <Form.Item
          name="guests"
          label={<span className={labelCls}>Party size (pax)</span>}
          rules={[{ required: true, message: "Required" }]}
        >
          <InputNumber min={1} max={30} className="w-full" />
        </Form.Item>
        <Form.Item
          name="restaurant_table_id"
          label={<span className={labelCls}>Table</span>}
          rules={[{ required: true, message: "Select a table" }]}
        >
          <Select
            placeholder={vacant.length ? "Select table" : "No vacant tables"}
            disabled={vacant.length === 0}
            showSearch
            optionFilterProp="label"
          >
            {vacant.map((t) => (
              <Option
                key={t.id}
                value={t.id}
                label={`${t.table_number} (${t.capacity} pax)`}
              >
                {t.table_number} · {t.capacity} seats
                {t.location ? ` · ${t.location}` : ""}
              </Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item name="status" label={<span className={labelCls}>Status</span>}>
          <Radio.Group>
            <Radio value="confirmed">Confirmed</Radio>
            <Radio value="seated">Seated</Radio>
          </Radio.Group>
        </Form.Item>
      </Form>
    </Modal>
  );
}