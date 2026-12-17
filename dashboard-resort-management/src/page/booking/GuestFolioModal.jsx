import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Form, Input, InputNumber, Modal, Radio, Select, Skeleton, message } from "antd";
import { MdReceipt, MdClose, MdSchedule } from "react-icons/md";
import { request } from "../../util/request";
import { getToken } from "../../util/auth";
import config from "../../util/config";
import { fmtAmt } from "../Payment/paymentHelpers";
import { fmtDateTime } from "../../util/fmtDateTime";
import usePermission from "../../util/usePermission";

const LATE_CHECKOUT_PRESETS = [
  { key: "2h", label: "2 Hours ($25)", amount: 25, description: "Late checkout fee — 2-hour extension" },
  { key: "half", label: "Half Day ($50)", amount: 50, description: "Late checkout fee — half-day extension" },
  { key: "full", label: "Full Day Extension", amount: null, description: "Stay extension — full additional day" },
  { key: "custom", label: "Custom amount", amount: null, description: null },
];

function estimateFullDayExtension(folio) {
  const lodging = Number(folio?.totals?.lodging_total ?? 0);
  const roomLines = folio?.room_charges ?? [];
  const nights = roomLines.reduce((sum, line) => sum + Number(line.quantity ?? 1), 0) || 1;
  if (lodging > 0) {
    return Math.round((lodging / nights) * 100) / 100;
  }
  return 100;
}

function FolioLoadingSkeleton() {
  return (
    <div className="space-y-4 min-h-[340px]" aria-busy="true" aria-label="Guest folio">
      <div className="grid sm:grid-cols-2 gap-3">
        <Skeleton active paragraph={{ rows: 2, width: ["70%", "55%"] }} title={{ width: "30%" }} />
        <Skeleton active paragraph={{ rows: 2, width: ["75%", "60%"] }} title={{ width: "25%" }} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {["lodging", "incidentals", "paid", "balance"].map((key) => (
          <Skeleton key={key} active title={false} paragraph={{ rows: 1, width: "75%" }} className="!px-2" />
        ))}
      </div>
      <Skeleton active title={{ width: "28%" }} paragraph={{ rows: 4, width: ["100%", "92%", "88%", "80%"] }} />
      <Skeleton active title={{ width: "32%" }} paragraph={{ rows: 5, width: ["100%", "90%", "95%", "85%", "90%"] }} />
    </div>
  );
}

const CHARGE_TYPES = [
  { value: "minibar", label: "Minibar" },
  { value: "laundry", label: "Laundry" },
  { value: "spa", label: "Spa" },
  { value: "restaurant", label: "Restaurant" },
  { value: "transportation", label: "Transportation" },
  { value: "extra_bed", label: "Extra bed" },
  { value: "service", label: "Service" },
  { value: "adjustment", label: "Adjustment" },
  { value: "discount", label: "Credit / discount" },
];

export default function GuestFolioModal({ booking, open, onClose, dark, onFolioUpdated }) {
  const [folio, setFolio] = useState(null);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [lateFeeOpen, setLateFeeOpen] = useState(false);
  const [latePreset, setLatePreset] = useState("2h");
  const [lateCustomAmount, setLateCustomAmount] = useState(25);
  const [lateNote, setLateNote] = useState("");
  const [latePosting, setLatePosting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [voidingId, setVoidingId] = useState(null);
  const [voidReason, setVoidReason] = useState("");
  const [form] = Form.useForm();

  const { canAny, isAdmin } = usePermission();
  const canMutateFolio =
    isAdmin || canAny("folios.update", "payments.create", "resort.payments.create");
  const canVoidFolio =
    isAdmin || canAny("folios.void", "folios.update", "payments.refund");

  const load = useCallback(async () => {
    if (!booking?.id) return;
    setLoading(true);
    const res = await request(`admin/bookings/${booking.id}/folio`, "get");
    setLoading(false);
    if (res?.data) {
      setFolio(res.data);
    } else {
      message.error(res?.errors?.message ?? "Could not load guest folio");
    }
  }, [booking?.id]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const totals = folio?.totals ?? {};
  const incidentals = folio?.incidental_charges ?? [];
  const folioOperational =
    folio?.folio?.status === "open" &&
    ["confirmed", "checked_in", "checked_out"].includes(booking?.status);
  const canPost = Boolean(canMutateFolio && folioOperational);
  const canVoidCharge = Boolean(canVoidFolio && folioOperational);
  const folioReadOnly = Boolean(folioOperational && !canMutateFolio && !canVoidFolio);

  const onPost = async (values) => {
    if (!canMutateFolio) {
      message.error("You do not have permission to post folio charges.");
      return;
    }
    setPosting(true);
    const res = await request(`admin/bookings/${booking.id}/folio/charges`, "post", {
      ...values,
      idempotency_key: values.idempotency_key || `staff-${booking.id}-${Date.now()}`,
    });
    setPosting(false);
    if (res?.folio) {
      setFolio(res.folio);
      form.resetFields();
      onFolioUpdated?.(res.folio);
      message.success("Charge posted");
    } else {
      message.error(res?.errors?.message ?? res?.errors?.amount?.[0] ?? "Failed to post charge");
    }
  };

  const onVoid = async (chargeId) => {
    if (!canVoidFolio) {
      message.error("You do not have permission to void folio charges.");
      return;
    }
    if (!voidReason.trim()) {
      message.warning("Enter a void reason");
      return;
    }
    setVoidingId(chargeId);
    const res = await request(`admin/folio-charges/${chargeId}/void`, "post", { void_reason: voidReason });
    setVoidingId(null);
    if (res?.folio) {
      setFolio(res.folio);
      setVoidReason("");
      onFolioUpdated?.(res.folio);
      message.success("Charge voided");
    } else {
      message.error(res?.errors?.message ?? "Void failed");
    }
  };

  const handleDownloadPdf = async () => {
    const bookingId = booking?.id;
    if (!bookingId) return;
    try {
      setDownloadingPdf(true);
      const token = getToken();
      if (!token) {
        message.error("Session expired. Please re-login.");
        return;
      }

      const baseUrl = config.base_url.endsWith("/") ? config.base_url : `${config.base_url}/`;
      const pdfUrl = `${baseUrl}admin/bookings/${bookingId}/folio/pdf`;

      const response = await fetch(pdfUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/pdf",
        },
      });

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Session expired. Please re-login.");
        }
        if (response.status === 403) {
          throw new Error("You do not have permission to download folios.");
        }
        if (response.status === 404) {
          throw new Error("Folio PDF not found for this reservation.");
        }
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body?.errors?.message ?? body?.message ?? "Failed to generate folio PDF.");
        }
        throw new Error("Failed to generate folio PDF.");
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `Folio-${booking?.booking_code || bookingId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
      message.success("Folio PDF downloaded successfully.");
    } catch (err) {
      message.error(err?.message || "Failed to download folio PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const panel = dark ? "bg-gray-800 text-gray-100" : "bg-white text-[#102A43]";
  const sub = dark ? "text-gray-400" : "text-[#486581]";
  const border = dark ? "border-gray-700" : "border-[#D9E2EC]";

  const activeCharges = useMemo(
    () => incidentals.filter((c) => !c.voided_at),
    [incidentals]
  );

  const fullDayAmount = useMemo(() => estimateFullDayExtension(folio), [folio]);

  const resolveLateFee = () => {
    const preset = LATE_CHECKOUT_PRESETS.find((p) => p.key === latePreset);
    if (!preset) return null;
    if (latePreset === "custom") {
      const amount = Number(lateCustomAmount);
      if (!Number.isFinite(amount) || amount <= 0) return null;
      return {
        amount,
        description: "Late checkout / stay extension fee (custom)",
      };
    }
    const amount = preset.key === "full" ? fullDayAmount : preset.amount;
    return {
      amount,
      description: preset.description,
    };
  };

  const postLateCheckoutFee = async () => {
    if (!canMutateFolio) {
      message.error("You do not have permission to post folio charges.");
      return;
    }
    const fee = resolveLateFee();
    if (!fee) {
      message.warning("Enter a valid fee amount");
      return;
    }
    setLatePosting(true);
    const noteParts = [lateNote.trim(), fee.description].filter(Boolean);
    const res = await request(`admin/bookings/${booking.id}/folio/charges`, "post", {
      charge_type: "service",
      description: fee.description,
      quantity: 1,
      unit_price: fee.amount,
      note: noteParts.join(" — ") || undefined,
      idempotency_key: `late-checkout-${booking.id}-${latePreset}-${fee.amount}-${Date.now()}`,
    });
    setLatePosting(false);
    if (res?.folio) {
      setFolio(res.folio);
      onFolioUpdated?.(res.folio);
      message.success(`Late fee posted — balance ${fmtAmt(res.folio?.totals?.balance_due)}`);
      setLateFeeOpen(false);
      setLateNote("");
      setLatePreset("2h");
    } else {
      message.error(res?.errors?.message ?? "Could not post late checkout fee");
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={920}
      title={
        <span className="inline-flex items-center gap-2">
          <MdReceipt className="text-[#FF6B00]" /> Guest folio — {booking?.booking_code}
        </span>
      }
      destroyOnHidden
    >
      {loading && !folio ? (
        <FolioLoadingSkeleton />
      ) : (
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          <div className={`grid sm:grid-cols-2 gap-3 p-3 rounded-lg border ${border} ${panel}`}>
            <div>
              <p className={`text-xs uppercase ${sub}`}>Guest</p>
              <p className="font-semibold">{folio?.booking?.guest?.name ?? booking?.user?.name}</p>
              <p className={`text-sm ${sub}`}>{folio?.booking?.guest?.email ?? booking?.user?.email}</p>
            </div>
            <div>
              <p className={`text-xs uppercase ${sub}`}>Stay</p>
              <p className="text-sm">{fmtDateTime(folio?.booking?.check_in)} → {fmtDateTime(folio?.booking?.check_out)}</p>
              <p className={`text-sm ${sub}`}>Status: {folio?.booking?.status ?? booking?.status}</p>
            </div>
          </div>

          <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2`}>
            {[
              ["Lodging", totals.lodging_total],
              ["Incidentals", totals.incidentals_total],
              ["Paid", totals.net_paid],
              ["Balance", totals.balance_due],
            ].map(([label, val]) => (
              <div key={label} className={`p-2 rounded-lg border ${border} ${panel}`}>
                <p className={`text-xs ${sub}`}>{label}</p>
                <p className="font-bold text-[#FF6B00]">{fmtAmt(val)}</p>
              </div>
            ))}
          </div>

          {folioReadOnly && (
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ring-1 ${
                dark
                  ? "bg-slate-800 text-slate-300 ring-slate-600"
                  : "bg-slate-100 text-slate-600 ring-slate-200"
              }`}
            >
              Read-only folio — charge posting requires financial permissions
            </span>
          )}

          {canPost && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="primary"
                icon={<MdSchedule />}
                className="bg-amber-600 hover:!bg-amber-700 border-0"
                onClick={() => setLateFeeOpen(true)}
              >
                Add Late Checkout Fee / បន្ថែមថ្លៃចេញយឺត
              </Button>
            </div>
          )}

          <section>
            <h4 className="font-semibold mb-2">Room charges</h4>
            <div className={`rounded-lg border overflow-hidden ${border}`}>
              <table className="w-full text-sm">
                <thead className={dark ? "bg-gray-700/50" : "bg-[#F5F8FC]"}>
                  <tr>
                    <th className="text-left p-2">Description</th>
                    <th className="text-right p-2">Qty</th>
                    <th className="text-right p-2">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(folio?.room_charges ?? []).map((line, i) => (
                    <tr key={i} className={`border-t ${border}`}>
                      <td className="p-2">{line.description}</td>
                      <td className="p-2 text-right">{line.quantity}</td>
                      <td className="p-2 text-right">{fmtAmt(line.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h4 className="font-semibold mb-2">Incidental charges</h4>
            <div className={`rounded-lg border overflow-hidden ${border}`}>
              <table className="w-full text-sm">
                <thead className={dark ? "bg-gray-700/50" : "bg-[#F5F8FC]"}>
                  <tr>
                    <th className="text-left p-2">Type</th>
                    <th className="text-left p-2">Description</th>
                    <th className="text-right p-2">Amount</th>
                    <th className="p-2 w-28">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {incidentals.length === 0 ? (
                    <tr><td colSpan={4} className={`p-3 ${sub}`}>No incidental charges yet.</td></tr>
                  ) : (
                    incidentals.map((c) => (
                      <tr key={c.id} className={`border-t ${border} ${c.voided_at ? "opacity-50" : ""}`}>
                        <td className="p-2 capitalize">{c.charge_type?.replace("_", " ")}</td>
                        <td className="p-2">
                          {c.description}
                          {c.voided_at && <span className={`block text-xs ${sub}`}>Voided: {c.void_reason}</span>}
                        </td>
                        <td className="p-2 text-right">{fmtAmt(c.amount)}</td>
                        <td className="p-2">
                          {canVoidCharge && !c.voided_at && (
                            <Button
                              size="small"
                              danger
                              loading={voidingId === c.id}
                              onClick={() => onVoid(c.id)}
                              icon={<MdClose />}
                            >
                              Void
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {canVoidCharge && activeCharges.length > 0 && (
              <Input.TextArea
                className="mt-2"
                rows={2}
                placeholder="Void reason (required before voiding a charge)"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
            )}
          </section>

          {canPost && (
            <section className={`p-3 rounded-lg border ${border}`}>
              <h4 className="font-semibold mb-2">Post charge</h4>
              <Form form={form} layout="vertical" onFinish={onPost} initialValues={{ quantity: 1 }}>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Form.Item name="charge_type" label="Type" rules={[{ required: true }]}>
                    <Select options={CHARGE_TYPES} />
                  </Form.Item>
                  <Form.Item name="description" label="Description" rules={[{ required: true }]}>
                    <Input maxLength={255} />
                  </Form.Item>
                  <Form.Item name="quantity" label="Quantity" rules={[{ required: true }]}>
                    <InputNumber min={0.01} className="w-full" />
                  </Form.Item>
                  <Form.Item name="unit_price" label="Unit price (USD)" rules={[{ required: true }]}>
                    <InputNumber min={0} step={0.01} className="w-full" />
                  </Form.Item>
                </div>
                <Form.Item name="note" label="Note">
                  <Input.TextArea rows={2} />
                </Form.Item>
                <Button type="primary" htmlType="submit" loading={posting} className="bg-[#FF6B00]">
                  Post charge
                </Button>
              </Form>
            </section>
          )}

          <div className="flex flex-wrap gap-2 justify-end">
            <Button onClick={load} loading={loading}>Refresh</Button>
            <Button onClick={handleDownloadPdf} loading={downloadingPdf}>
              Download invoice PDF
            </Button>
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
      )}

      <Modal
        title="Late checkout / stay extension"
        open={lateFeeOpen}
        onCancel={() => !latePosting && setLateFeeOpen(false)}
        onOk={postLateCheckoutFee}
        confirmLoading={latePosting}
        okText="Post fee to folio"
        destroyOnHidden
      >
        <p className={`text-sm mb-3 ${sub}`}>
          Select a preset or enter a custom amount. The guest balance updates immediately after posting.
        </p>
        <Radio.Group
          value={latePreset}
          onChange={(e) => setLatePreset(e.target.value)}
          className="flex flex-col gap-2 w-full"
        >
          {LATE_CHECKOUT_PRESETS.map((p) => (
            <Radio key={p.key} value={p.key}>
              {p.key === "full"
                ? `${p.label} (${fmtAmt(fullDayAmount)})`
                : p.key === "custom"
                  ? p.label
                  : p.label}
            </Radio>
          ))}
        </Radio.Group>
        {latePreset === "custom" && (
          <InputNumber
            className="w-full mt-3"
            min={0.01}
            step={0.01}
            addonBefore="USD"
            value={lateCustomAmount}
            onChange={(v) => setLateCustomAmount(v ?? 0)}
            placeholder="Custom fee amount"
          />
        )}
        <Input.TextArea
          className="mt-3"
          rows={2}
          placeholder="Billing note (optional) — e.g. approved by duty manager"
          value={lateNote}
          onChange={(e) => setLateNote(e.target.value)}
        />
      </Modal>
    </Modal>
  );
}
