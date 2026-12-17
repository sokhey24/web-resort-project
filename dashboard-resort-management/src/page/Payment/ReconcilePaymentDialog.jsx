import { useState } from "react";
import { Input, Modal, Radio, Select, message } from "antd";
import { request } from "../../util/request";
import { bookingCode, fmtAmt } from "./paymentHelpers";

const REFUND_REASONS = [
  { value: "guest_cancellation", label: "Guest Cancellation" },
  { value: "overpayment", label: "Overpayment" },
  { value: "duplicate_charge", label: "Duplicate Charge" },
  { value: "inventory_unavailable", label: "Inventory Unavailable" },
  { value: "service_recovery", label: "Service Recovery" },
];

export default function ReconcilePaymentDialog({ open, payment, dark, onClose, onResolved }) {
  const [action, setAction] = useState("force");
  const [bookingId, setBookingId] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [auditNotes, setAuditNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const shell = dark ? "text-gray-100" : "text-[#102A43]";
  const sub = dark ? "text-gray-400" : "text-[#829AB1]";

  const resetAndClose = () => {
    setAction("force");
    setBookingId("");
    setRefundReason("");
    setAuditNotes("");
    onClose?.();
  };

  const submit = async () => {
    if (!payment?.id) return;

    const payload = { action };
    if (action === "reassign") {
      const id = Number.parseInt(String(bookingId).trim(), 10);
      if (!Number.isFinite(id) || id < 1) {
        message.error("Enter a valid booking ID.");
        return;
      }
      payload.booking_id = id;
      if (auditNotes.trim()) payload.notes = auditNotes.trim();
    } else if (action === "refund") {
      if (!refundReason) {
        message.error("Select a refund reason.");
        return;
      }
      const label = REFUND_REASONS.find((r) => r.value === refundReason)?.label ?? refundReason;
      payload.reason = label;
    } else if (action === "force") {
      if (!auditNotes.trim()) {
        message.error("Audit notes are required for force reconcile.");
        return;
      }
      payload.notes = auditNotes.trim();
    }

    setBusy(true);
    const res = await request(`admin/payments/${payment.id}/reconcile`, "put", payload);
    setBusy(false);

    if (res?.errors) {
      message.error(res.errors.message ?? "Reconciliation failed.");
      return;
    }

    message.success("Payment successfully reconciled.");
    resetAndClose();
    onResolved?.(res?.data ?? res);
  };

  return (
    <Modal
      open={open}
      title="Resolve reconciliation / ផ្ទៀងផ្ទាត់ការទូទាត់"
      onCancel={() => !busy && resetAndClose()}
      onOk={submit}
      okText="Apply resolution"
      confirmLoading={busy}
      destroyOnHidden
      width={520}
    >
      {payment && (
        <div className="space-y-4">
          <div className={`rounded-lg border p-3 text-sm space-y-1.5 ${dark ? "border-gray-600 bg-gray-900/50" : "border-amber-200 bg-amber-50"}`}>
            <div className="flex justify-between gap-2">
              <span className={sub}>Payment</span>
              <span className="font-mono font-semibold">{payment.payment_id}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className={sub}>Reference</span>
              <span className="font-mono">{bookingCode(payment)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className={sub}>Guest</span>
              <span>{payment.guest?.name ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className={sub}>Captured</span>
              <span className="font-semibold text-green-600">{fmtAmt(payment.paid_amount ?? payment.amount)}</span>
            </div>
            {payment.reconciliation_reason && (
              <p className={`text-xs mt-2 pt-2 border-t ${dark ? "border-gray-700 text-amber-300" : "border-amber-200 text-amber-900"}`}>
                {payment.reconciliation_reason}
              </p>
            )}
          </div>

          <div>
            <p className={`text-xs font-semibold mb-2 ${shell}`}>Resolution action</p>
            <Radio.Group value={action} onChange={(e) => setAction(e.target.value)} className="flex flex-col gap-2">
              <Radio value="reassign">Re-assign to booking</Radio>
              <Radio value="refund">Mark for refund (finance follow-up)</Radio>
              <Radio value="force">Force reconcile (audit notes required)</Radio>
            </Radio.Group>
          </div>

          {action === "reassign" && (
            <div>
              <label className={`block text-xs font-medium mb-1 ${sub}`}>Target booking ID</label>
              <Input
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
                placeholder="e.g. 1042"
                disabled={busy}
              />
            </div>
          )}

          {action === "refund" && (
            <div>
              <label className={`block text-xs font-medium mb-1 ${sub}`}>Refund reason</label>
              <Select
                className="w-full"
                placeholder="Select reason…"
                value={refundReason || undefined}
                onChange={setRefundReason}
                options={REFUND_REASONS}
                disabled={busy}
              />
            </div>
          )}

          {(action === "force" || action === "reassign") && (
            <div>
              <label className={`block text-xs font-medium mb-1 ${sub}`}>
                Staff audit notes{action === "force" ? " (required)" : " (optional)"}
              </label>
              <Input.TextArea
                rows={3}
                value={auditNotes}
                onChange={(e) => setAuditNotes(e.target.value)}
                placeholder="Document why funds are being re-assigned or manually cleared."
                disabled={busy}
              />
            </div>
          )}

          <p className={`text-xs ${sub}`}>
            Refunds cannot be issued until reconciliation is cleared. Use &quot;Mark for refund&quot; to release the lock and queue finance.
          </p>
        </div>
      )}
    </Modal>
  );
}