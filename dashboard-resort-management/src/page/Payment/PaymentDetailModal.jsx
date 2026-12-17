import { useEffect, useRef, useState } from "react";
import { Modal, Spin, message } from "antd";
import { MdClose, MdPrint, MdPictureAsPdf, MdDownload, MdVisibility, MdQrCode, MdCheckCircle, MdDelete } from "react-icons/md";
import KhqrPaymentModal from "./KhqrPaymentModal";
import { request } from "../../util/request";
import { usePermission } from "../../util/usePermission";
import { fmtDateTime } from "../../util/fmtDateTime";
import PaymentReceiptPreview from "./PaymentReceiptPreview";
import PrintPortal from "./PrintPortal";
import { guestCountLabel, normalizeDocumentRooms } from "./invoiceDocumentHelpers";
import {
  bookingRoomLabel,
  roomSummary,
  effectivePaymentStatus,
  paymentIsRefundable,
  PAY_STATUS,
} from "./paymentHelpers";
import ReconcilePaymentDialog from "./ReconcilePaymentDialog";
import useRole from "../../util/useRole";
import { InvoiceRoomAccommodationSection, InvoiceRoomFeatures } from "./InvoiceRoomSections";
import PaymentDetailResortInvoice from "./PaymentDetailResortInvoice";
import { usePaymentReceipt } from "../../hooks/usePaymentReceipt";
import RefundConfirmDialog from "./RefundConfirmDialog";

// ── Helpers ────────────────────────────────────────────────────
const fmtAmt = (v) =>
  `$${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_COLOR = {
  paid:      "text-green-500",
  pending:   "text-yellow-500",
  partial:   "text-blue-500",
  refunded:  "text-orange-500",
  cancelled: "text-gray-500",
  failed:    "text-red-500",
  reconciliation_needed: "text-amber-500",
};

function InfoRow({ label, value, dark, colorCls }) {
  return (
    <div className="flex items-start justify-between py-1.5 gap-4">
      <span className={`text-xs shrink-0 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>{label}</span>
      <span className={`text-xs font-medium text-right break-all ${colorCls ?? (dark ? "text-gray-200" : "text-[#102A43]")}`}>
        {value ?? "—"}
      </span>
    </div>
  );
}

function Section({ title, children, dark }) {
  return (
    <div className={`rounded-lg border p-3 mb-3 ${dark ? "border-gray-700 bg-gray-800/60" : "border-[#D9E2EC] bg-[#F5F8FC]"}`}>
      <p className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
        {title}
      </p>
      {children}
    </div>
  );
}

// ── Actions per status (plain function, not a hook) ──────────
function getActions(payment, can, canReconcile, { includeView = true, includeReconcile = true, includeDelete = true } = {}) {
  const s = effectivePaymentStatus(payment)?.toLowerCase();
  const actions = [];
  if (includeView && can("payments.view")) {
    actions.push({ key: "view", label: "View Receipt", icon: <MdVisibility size={14} /> });
  }

  if (s === PAY_STATUS.RECONCILIATION_NEEDED) {
    if (includeReconcile && canReconcile) {
      actions.push({
        key: "reconcile",
        label: "Resolve Reconciliation / ផ្ទៀងផ្ទាត់ការទូទាត់",
        icon: <MdCheckCircle size={14} />,
      });
    }
  }

  const showPaidTools = s === "paid" || (String(payment?.status).toLowerCase() === "paid" && s !== PAY_STATUS.RECONCILIATION_NEEDED);
  if (showPaidTools) {
    if (can("payments.print")) actions.push({ key: "print",   label: "Print Receipt",        icon: <MdPrint size={14} /> });
    if (can("payments.pdf"))   actions.push({ key: "pdf",     label: "Generate PDF",         icon: <MdPictureAsPdf size={14} /> });
    if (can("payments.pdf"))   actions.push({ key: "download",label: "Download PDF",         icon: <MdDownload size={14} /> });
    if (paymentIsRefundable(payment) && can("payments.refund")) {
      actions.push({ key: "refund",  label: "Refund Payment",       icon: <MdClose size={14} /> });
    }
  }
  if (s === "partial") {
    if (can("payments.print")) actions.push({ key: "print",   label: "Print Partial Receipt", icon: <MdPrint size={14} /> });
    if (can("payments.pdf"))   actions.push({ key: "pdf",     label: "Generate Partial PDF",  icon: <MdPictureAsPdf size={14} /> });
  }
  if (s === "pending") {
    if (can("payments.print")) actions.push({ key: "print",   label: "Print",                icon: <MdPrint size={14} /> });
    if (can("payments.pdf"))   actions.push({ key: "pdf",     label: "Generate PDF",         icon: <MdPictureAsPdf size={14} /> });
  }
  if (s === "refunded") {
    if (can("payments.print")) actions.push({ key: "print",   label: "Print Refund Receipt", icon: <MdPrint size={14} /> });
    if (can("payments.pdf"))   actions.push({ key: "pdf",     label: "Generate Refund PDF",  icon: <MdPictureAsPdf size={14} /> });
    if (can("payments.pdf"))   actions.push({ key: "download",label: "Download Refund PDF",  icon: <MdDownload size={14} /> });
  }
  if (s === "cancelled") {
    if (can("payments.print")) actions.push({ key: "print",   label: "Print Cancellation",   icon: <MdPrint size={14} /> });
  }
  if (includeDelete && can("payments.delete")) {
    actions.push({ key: "delete", label: "Delete Payment", icon: <MdDelete size={14} />, danger: true });
  }
  return actions;
}

// ── ActionDropdown (exported for table row use) ────────────────
export function ActionDropdown({
  payment,
  dark,
  onView,
  onRefunded,
  onDelete,
  compact = false,
  omitKeys = [],
}) {
  const [open, setOpen]     = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const ref                 = useRef(null);
  const { can }             = usePermission();
  const { isAdmin }         = useRole();
  const canReconcile        = isAdmin || can("payments.reconcile");
  const { pdfBusy, generatePdf } = usePaymentReceipt();

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const handleAction = async (key) => {
    setOpen(false);
    if (key === "view")  { onView(payment);         return; }
    if (key === "print") { onView(payment, "print"); return; }

    if (key === "refund") {
      if (!paymentIsRefundable(payment)) return;
      setRefundOpen(true);
      return;
    }

    if (key === "reconcile") {
      setReconcileOpen(true);
      return;
    }

    if (key === "delete") {
      onDelete?.(payment);
      return;
    }

    if (key === "pdf" || key === "download") {
      await generatePdf(payment.id, payment.payment_id, {
        download: key === "download",
        messageKey: "pdf_row",
      });
    }
  };

  const actions = getActions(payment, can, canReconcile, {
    includeView: !omitKeys.includes("view"),
    includeReconcile: !omitKeys.includes("reconcile"),
    includeDelete: Boolean(onDelete) && !omitKeys.includes("delete"),
  }).filter((a) => !omitKeys.includes(a.key));
  if (!actions.length) return <span className={`text-xs ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>—</span>;

  const btnCls = dark
    ? `inline-flex items-center justify-center gap-1 rounded-lg text-xs font-medium bg-gray-700 text-gray-300 hover:bg-gray-600 disabled:opacity-40 transition-colors ${compact ? "w-8 h-8 p-0" : "px-2.5 py-1"}`
    : `inline-flex items-center justify-center gap-1 rounded-lg text-xs font-medium bg-[#F5F8FC] text-[#486581] hover:bg-[#E8EEF4] disabled:opacity-40 transition-colors ${compact ? "w-8 h-8 p-0" : "px-2.5 py-1"}`;

  const submitRefund = async ({ refund_amount, reason }) => {
    setRefundBusy(true);
    message.loading({ content: "Processing refund…", key: "refund_row" });
    const res = await request(`admin/payments/${payment.id}/refund`, "post", { refund_amount, reason });
    setRefundBusy(false);
    if (res?.errors) {
      message.error({ content: res.errors.message ?? "Refund failed.", key: "refund_row" });
      return;
    }
    message.success({ content: "Refund processed.", key: "refund_row" });
    setRefundOpen(false);
    onRefunded?.();
  };

  return (
    <>
      <div className="relative" ref={ref}>
        <button
          type="button"
          disabled={pdfBusy}
          onClick={() => setOpen((o) => !o)}
          className={btnCls}
          aria-label="More payment actions"
        >
          {pdfBusy ? <span className="animate-spin inline-block">⏳</span> : (compact ? "⋯" : "Actions")}
          {!compact && <span className="ml-0.5 text-[10px]">▾</span>}
        </button>

        {open && (
          <div className={`absolute right-0 z-50 mt-1 w-48 rounded-lg border shadow-xl overflow-hidden ${
            dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]"
          }`}>
            {actions.map((a) => (
              <button
                key={a.key}
                onClick={() => handleAction(a.key)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-xs transition-colors ${
                  dark ? "text-gray-300 hover:bg-gray-700" : "text-[#486581] hover:bg-[#F5F8FC]"
                }`}
              >
                {a.icon} {a.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <RefundConfirmDialog
        open={refundOpen}
        payment={payment}
        dark={dark}
        loading={refundBusy}
        onCancel={() => !refundBusy && setRefundOpen(false)}
        onConfirm={submitRefund}
      />

      <ReconcilePaymentDialog
        open={reconcileOpen}
        payment={payment}
        dark={dark}
        onClose={() => setReconcileOpen(false)}
        onResolved={() => {
          setReconcileOpen(false);
          onRefunded?.();
        }}
      />
    </>
  );
}

// ── Payment Detail Modal ───────────────────────────────────────
export default function PaymentDetailModal({ payment, open, onClose, dark, autoPrint = false, onUpdated }) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [khqrOpen, setKhqrOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const { can } = usePermission();
  const { isAdmin } = useRole();
  const canReconcile = isAdmin || can("payments.reconcile");
  const { pdfBusy, generatePdf, printReceipt } = usePaymentReceipt();

  useEffect(() => {
    if (!open) {
      setData(null);
      setLoading(false);
      return;
    }
    setShowReceipt(false);
    if (payment) {
      setData(payment);
      setLoading(false);
    } else {
      setData(null);
      setLoading(true);
    }
  }, [open, payment]);

  // Auto-print after data loads (triggered from "Print" action in table row)
  useEffect(() => {
    if (autoPrint && data && !loading) {
      setShowReceipt(true);
      setTimeout(() => window.print(), 500);
    }
  }, [autoPrint, data, loading]);

  const handlePrint = async () => {
    await printReceipt(data?.id, {
      onBeforePrint: () => setShowReceipt(true),
    });
  };

  const handlePdf = async () => {
    await generatePdf(data.id, data?.payment_id, { download: true, messageKey: "pdf_modal" });
  };

  const p          = data;
  const canResumeKhqr = p?.status === "pending"
    && p?.khqr_md5
    && p?.source === "resort"
    && p?.reference?.booking_id;
  const khqrGateway = String(p?.payment_method || "").includes("acleda") ? "acleda-khqr" : "aba-khqr";
  const documentRooms = normalizeDocumentRooms({
    referenceRooms: p?.reference?.rooms,
    booking: p?.reference,
  });
  const isResortPayment = (p?.source ?? payment?.source ?? "resort") !== "restaurant";
  const effectiveStatus = p ? effectivePaymentStatus(p) : null;
  const statusCls  = STATUS_COLOR[effectiveStatus?.toLowerCase()] ?? STATUS_COLOR[p?.status?.toLowerCase()] ?? "text-yellow-500";
  const divider    = dark ? "border-gray-700" : "border-[#D9E2EC]";
  const modalBg    = dark ? "bg-gray-900"     : "bg-white";
  const titleCls   = dark ? "text-gray-100"   : "text-[#102A43]";
  const subText    = dark ? "text-gray-400"   : "text-[#829AB1]";

  return (
    <>
      {/* Receipt hidden in UI, visible only on print */}
      <PrintPortal active={showReceipt && !!p}>
        <PaymentReceiptPreview payment={p} />
      </PrintPortal>

      <Modal
        open={open}
        onCancel={onClose}
        footer={null}
        width={isResortPayment ? 820 : 700}
        destroyOnHidden
        styles={{
          body:    { padding: 0 },
          content: { padding: 0, borderRadius: "12px", overflow: "hidden",
                     background: dark ? "#111827" : "#ffffff" },
        }}
      >
        <div className={`${modalBg} rounded-xl`}>
          {/* Header */}
          <div className={`flex items-center justify-between px-5 py-4 border-b ${divider}`}>
            <div>
              <h3 className={`text-base font-semibold ${titleCls}`}>
                {isResortPayment ? "Resort payment" : "Payment detail"}
              </h3>
              {p && <p className={`text-xs mt-0.5 font-mono ${subText}`}>{p.payment_id}</p>}
            </div>
            <div className="flex items-center gap-2">
              {canResumeKhqr && can("payments.view") && (
                <button
                  type="button"
                  onClick={() => setKhqrOpen(true)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    dark ? "bg-[#FF6B00]/20 text-[#FF6B00] hover:bg-[#FF6B00]/30" : "bg-[#FFF3E8] text-[#FF6B00] hover:bg-orange-100"
                  }`}
                >
                  <MdQrCode size={14} /> Resume KHQR
                </button>
              )}
              {canReconcile && p && effectiveStatus === PAY_STATUS.RECONCILIATION_NEEDED && (
                <button
                  type="button"
                  onClick={() => setReconcileOpen(true)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    dark ? "bg-amber-900/40 text-amber-300 hover:bg-amber-900/60" : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                  }`}
                >
                  <MdCheckCircle size={14} /> Reconcile
                </button>
              )}
              {can("payments.print") && p && (
                <button
                  onClick={handlePrint}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    dark ? "bg-gray-700 text-gray-300 hover:bg-gray-600" : "bg-[#F5F8FC] text-[#486581] hover:bg-[#E8EEF4]"
                  }`}
                >
                  <MdPrint size={14} /> Print
                </button>
              )}
              {can("payments.pdf") && p && (
                <button
                  onClick={handlePdf}
                  disabled={pdfBusy}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${
                    dark ? "bg-blue-900/40 text-blue-400 hover:bg-blue-900/60" : "bg-blue-50 text-blue-600 hover:bg-blue-100"
                  }`}
                >
                  <MdPictureAsPdf size={14} />
                  {pdfBusy ? "Generating…" : "Generate PDF"}
                </button>
              )}
              <button
                onClick={onClose}
                className={`p-1.5 rounded-lg transition-colors ${dark ? "hover:bg-gray-700 text-gray-400" : "hover:bg-[#F5F8FC] text-[#829AB1]"}`}
              >
                <MdClose size={18} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className={`px-5 py-4 ${isResortPayment ? "max-h-[85vh] overflow-y-auto" : "max-h-[76vh] overflow-y-auto"}`}>
            {loading ? (
              <div className="flex items-center justify-center py-16"><Spin /></div>
            ) : !p ? (
              <div className={`text-center py-16 text-sm ${subText}`}>No payment data found.</div>
            ) : isResortPayment ? (
              <PaymentDetailResortInvoice payment={p} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* ── Left ── */}
                <div>
                  <Section title="Payment Information" dark={dark}>
                    <InfoRow label="Payment ID"      value={p.payment_id}                                                    dark={dark} />
                    <InfoRow
                      label="Status"
                      value={effectiveStatus?.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                      dark={dark}
                      colorCls={statusCls}
                    />
                    {p.reconciliation_reason && (
                      <InfoRow label="Reconciliation" value={p.reconciliation_reason} dark={dark} colorCls="text-amber-500" />
                    )}
                    <InfoRow label="Date"            value={p.paid_at ? new Date(p.paid_at).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" }) : "—"} dark={dark} />
                    <InfoRow label="Time"            value={p.paid_at ? new Date(p.paid_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"} dark={dark} />
                    <InfoRow label="Amount"          value={fmtAmt(p.amount)}                                                dark={dark} />
                    <InfoRow label="Currency"        value={p.currency ?? "USD"}                                             dark={dark} />
                    <InfoRow label="Payment Method"  value={p.payment_method}                                                dark={dark} />
                    <InfoRow label="Transaction ID"  value={p.transaction_id}                                                dark={dark} />
                    <InfoRow label="Gateway"         value={p.gateway}                                                       dark={dark} />
                    {p.payment_reference && p.gateway === "stripe" && (
                      <InfoRow label="Stripe reference" value={p.payment_reference} dark={dark} />
                    )}
                    {(p.card_brand || p.card_last4) && (
                      <InfoRow
                        label="Card"
                        value={
                          p.card_brand && p.card_last4
                            ? `${String(p.card_brand).toUpperCase()} •••• ${p.card_last4}`
                            : p.card_last4
                              ? `•••• ${p.card_last4}`
                              : String(p.card_brand).toUpperCase()
                        }
                        dark={dark}
                      />
                    )}
                  </Section>

                  <Section title="Guest Information" dark={dark}>
                    <InfoRow label="Name"     value={p.guest?.name}                                  dark={dark} />
                    <InfoRow label="Guest ID" value={p.guest?.id ? `USR-${p.guest.id}` : "—"}        dark={dark} />
                    <InfoRow label="Phone"    value={p.guest?.phone}                                  dark={dark} />
                    <InfoRow label="Email"    value={p.guest?.email}                                  dark={dark} />
                  </Section>
                </div>

                {/* ── Right ── */}
                <div>
                  {p.source === "restaurant" ? (
                    <Section title="Restaurant Order" dark={dark}>
                      <InfoRow label="Order ID"       value={p.reference?.order_code} dark={dark} />
                      <InfoRow label="Restaurant"     value={p.reference?.restaurant?.name} dark={dark} />
                      <InfoRow label="Table"          value={p.reference?.table?.table_number} dark={dark} />
                      <InfoRow label="Location"       value={p.reference?.table?.location} dark={dark} />
                      <InfoRow label="Order Date"     value={fmtDateTime(p.reference?.created_at)} dark={dark} />
                      <InfoRow label="Order Status"   value={p.reference?.status?.replace(/\b\w/g, (c) => c.toUpperCase())} dark={dark} />
                    </Section>
                  ) : (
                    <>
                  <Section title="Booking" dark={dark}>
                    <InfoRow label="Booking ID"     value={p.reference?.booking_code} dark={dark} />
                    <InfoRow label="Room Number"    value={roomSummary(p)} dark={dark} />
                    <InfoRow label="Guest"          value={p.guest?.name} dark={dark} />
                    <InfoRow label="Resort"         value={p.reference?.resort?.name} dark={dark} />
                    <InfoRow label="Branch"         value={p.reference?.branch?.name} dark={dark} />
                    <InfoRow label="Check-in"       value={fmtDateTime(p.reference?.check_in)} dark={dark} />
                    <InfoRow label="Check-out"      value={fmtDateTime(p.reference?.check_out)} dark={dark} />
                    <InfoRow label="Nights"         value={p.reference?.nights} dark={dark} />
                    <InfoRow label="Guests"         value={guestCountLabel(p.reference)} dark={dark} />
                    <InfoRow label="Booking Status" value={p.reference?.status?.replace(/\b\w/g, (c) => c.toUpperCase())} dark={dark} />
                  </Section>

                  {documentRooms.length > 0 && (
                    <>
                      <InvoiceRoomAccommodationSection rooms={documentRooms} dark={dark} />
                      <InvoiceRoomFeatures rooms={documentRooms} dark={dark} />
                    </>
                  )}
                    </>
                  )}

                  <Section title="Payment Breakdown" dark={dark}>
                    {p.invoice?.invoice_number && (
                      <InfoRow label="Invoice" value={p.invoice.invoice_number} dark={dark} />
                    )}
                    <InfoRow label="Original Subtotal" value={fmtAmt(p.breakdown?.subtotal)} dark={dark} />
                    {Number(p.breakdown?.room_discount_total ?? 0) > 0 && (
                      <InfoRow
                        label={`Room Discount (${Number(p.breakdown?.room_discount_percent ?? 0)}%)`}
                        value={`-${fmtAmt(p.breakdown?.room_discount_total)}`}
                        dark={dark}
                        colorCls="text-[#FF6B00]"
                      />
                    )}
                    {Number(p.breakdown?.coupon_discount ?? 0) > 0 && (
                      <InfoRow
                        label={`Coupon${p.breakdown?.coupon_code ? ` (${p.breakdown.coupon_code})` : ""}`}
                        value={`-${fmtAmt(p.breakdown?.coupon_discount)}`}
                        dark={dark}
                        colorCls="text-[#FF6B00]"
                      />
                    )}
                    {p.breakdown?.room_discount_total === undefined && (
                      <InfoRow label="Discount" value={`-${fmtAmt(p.breakdown?.discount)}`} dark={dark} />
                    )}
                    {Number(p.breakdown?.discount ?? 0) > 0 && (
                      <InfoRow label="Discounted Subtotal" value={fmtAmt(p.breakdown?.discounted_subtotal)} dark={dark} />
                    )}
                    <InfoRow label="Tax"               value={fmtAmt(p.breakdown?.tax)}                                                                                    dark={dark} />
                    <InfoRow label="Service Charge"    value={fmtAmt(p.breakdown?.service_charge)}                                                                         dark={dark} />
                    <div className={`border-t my-1.5 ${divider}`} />
                    <InfoRow label="Total Amount"      value={fmtAmt(p.breakdown?.total)}       dark={dark} colorCls="text-green-500"  />
                    <InfoRow label="Paid Amount"       value={fmtAmt(p.breakdown?.paid)}        dark={dark} />
                    <InfoRow
                      label="Remaining Balance"
                      value={fmtAmt(p.breakdown?.balance)}
                      dark={dark}
                      colorCls={Number(p.breakdown?.balance) > 0 ? "text-yellow-500" : undefined}
                    />
                    {Number(p.breakdown?.refund) > 0 && (
                      <InfoRow label="Refund Amount" value={fmtAmt(p.breakdown?.refund)} dark={dark} colorCls="text-orange-500" />
                    )}
                  </Section>

                  {p.notes && (
                    <Section title="Notes" dark={dark}>
                      <p className={`text-xs ${dark ? "text-gray-300" : "text-[#486581]"}`}>{p.notes}</p>
                    </Section>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Modal>

      <ReconcilePaymentDialog
        open={reconcileOpen}
        payment={p}
        dark={dark}
        onClose={() => setReconcileOpen(false)}
        onResolved={() => {
          setReconcileOpen(false);
          onUpdated?.();
        }}
      />

      {khqrOpen && p?.reference && (
        <KhqrPaymentModal
          booking={{
            id: p.reference.booking_id,
            booking_code: p.reference.booking_code,
            room_number: bookingRoomLabel(p.reference),
            rooms: p.reference.rooms,
            balance_due: p.breakdown?.balance ?? p.reference?.balance_due ?? p.amount,
            total_amount: p.breakdown?.total ?? p.reference?.total_amount ?? p.amount,
            resort: p.reference.resort,
          }}
          open={khqrOpen}
          dark={dark}
          gateway={khqrGateway}
          initialPayment={p}
          onClose={() => setKhqrOpen(false)}
          onPaid={() => {
            setKhqrOpen(false);
            onUpdated?.();
            onClose();
          }}
        />
      )}
    </>
  );
}
