import { useEffect, useMemo, useState } from "react";
import { Button, Select } from "antd";
import { MdClose } from "react-icons/md";
import { bookingCode, fmtAmt } from "./paymentHelpers";

export const REFUND_REASONS = [
  { value: "guest_cancellation", label: "Guest Cancellation" },
  { value: "overpayment", label: "Overpayment" },
  { value: "service_recovery", label: "Service Recovery" },
  { value: "duplicate_charge", label: "Duplicate Charge" },
  { value: "other", label: "Other (document in notes)" },
];

const reasonLabel = (value) => REFUND_REASONS.find((r) => r.value === value)?.label ?? value;

/**
 * Audited refund confirmation — replaces window.confirm for payment refunds.
 */
export default function RefundConfirmDialog({
  open,
  payment,
  dark,
  loading = false,
  onConfirm,
  onCancel,
}) {
  const [reason, setReason] = useState("");
  const [amountInput, setAmountInput] = useState("");

  const maxRefundable = useMemo(() => {
    const paid = Number(payment?.paid_amount ?? payment?.breakdown?.paid ?? payment?.amount ?? 0);
    const already = Number(payment?.refund_amount ?? payment?.breakdown?.refund ?? 0);
    return Math.max(0, Math.round((paid - already) * 100) / 100);
  }, [payment]);

  useEffect(() => {
    if (!open) {
      setReason("");
      setAmountInput("");
      return;
    }
    setAmountInput(maxRefundable > 0 ? maxRefundable.toFixed(2) : "");
  }, [open, maxRefundable]);

  if (!open || !payment) return null;

  const amount = Number.parseFloat(amountInput);
  const amountValid = Number.isFinite(amount) && amount >= 0.01 && amount <= maxRefundable + 0.001;
  const canSubmit = Boolean(reason) && amountValid && !loading;

  const guestName = payment?.guest?.name ?? "—";
  const refCode = bookingCode(payment);

  const shell = dark ? "bg-gray-800 border border-gray-700 text-gray-100" : "bg-white";
  const sub = dark ? "text-gray-400" : "text-[#829AB1]";
  const label = dark ? "text-gray-300" : "text-[#486581]";
  const inputCls = dark
    ? "w-full rounded-lg border border-gray-600 bg-gray-700 px-3 py-2 text-sm text-gray-100"
    : "w-full rounded-lg border border-[#D9E2EC] px-3 py-2 text-sm text-[#102A43]";

  const handleConfirm = () => {
    if (!canSubmit) return;
    onConfirm({
      refund_amount: Math.round(amount * 100) / 100,
      reason: reasonLabel(reason),
    });
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 px-4">
      <div className={`rounded-xl shadow-2xl w-full max-w-md p-6 ${shell}`} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold">Confirm refund</h3>
          <Button type="text" onClick={onCancel} disabled={loading} icon={<MdClose size={16} />} />
        </div>

        <div className={`rounded-lg border p-3 mb-4 space-y-2 text-sm ${dark ? "border-gray-600 bg-gray-900/40" : "border-[#D9E2EC] bg-[#F5F8FC]"}`}>
          <div className="flex justify-between gap-3">
            <span className={sub}>Booking / reference</span>
            <span className="font-mono font-medium text-right">{refCode}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className={sub}>Guest</span>
            <span className="font-medium text-right">{guestName}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className={sub}>Captured amount</span>
            <span className="font-semibold text-green-600 dark:text-green-400">
              {fmtAmt(payment?.breakdown?.paid ?? payment?.paid_amount ?? payment?.amount)}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className={sub}>Refundable balance</span>
            <span className="font-semibold">{fmtAmt(maxRefundable)}</span>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Refund reason (required)</label>
            <Select
              className="w-full"
              placeholder="Select audited reason…"
              value={reason || undefined}
              onChange={setReason}
              options={REFUND_REASONS}
              disabled={loading}
            />
          </div>
          <div>
            <label className={`block text-xs font-semibold mb-1.5 ${label}`}>Refund amount</label>
            <input
              type="number"
              min={0.01}
              max={maxRefundable}
              step={0.01}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className={inputCls}
              disabled={loading || maxRefundable <= 0}
            />
            {!amountValid && amountInput !== "" && (
              <p className="text-xs text-red-500 mt-1">Enter an amount between $0.01 and {fmtAmt(maxRefundable)}.</p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <Button onClick={onCancel} disabled={loading}>Cancel</Button>
          <Button
            type="primary"
            danger
            disabled={!canSubmit}
            loading={loading}
            onClick={handleConfirm}
          >
            Confirm refund
          </Button>
        </div>
      </div>
    </div>
  );
}