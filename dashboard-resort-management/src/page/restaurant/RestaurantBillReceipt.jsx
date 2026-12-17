/**
 * Thermal-style restaurant bill for window.print() (see .invoice-print-root in index.css).
 */

function fmtMoney(n) {
  const v = Number(n ?? 0);
  return `USD ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso);
  }
}

function orderTableLabel(order) {
  const table = order?.restaurant_table ?? order?.restaurantTable;
  if (table?.table_number) return `Table ${table.table_number}`;
  const rooms = order?.booking?.rooms;
  if (Array.isArray(rooms) && rooms.length) {
    const nums = rooms.map((r) => r.room_number).filter(Boolean).join(", ");
    if (nums) return `Room ${nums}`;
  }
  return "—";
}

function orderItems(order) {
  return order?.order_items ?? order?.orderItems ?? [];
}

function cashierName(order) {
  const u = order?.user;
  return u?.name ?? u?.email ?? "—";
}

export default function RestaurantBillReceipt({ bill, brand }) {
  const order = bill?.order ?? {};
  const items = orderItems(order);
  const headerName = brand?.name ?? order?.branch?.name ?? "Restaurant";
  const headerAddr = brand?.address ?? "";
  const headerPhone = brand?.phone ?? "";
  const headerLogo = brand?.logoUrl ?? null;

  return (
    <div
      className="resort-invoice-receipt"
      style={{
        maxWidth: 320,
        margin: "0 auto",
        padding: 16,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        fontSize: 12,
        color: "#111",
        background: "#fff",
      }}
    >
      <div style={{ textAlign: "center", marginBottom: 12, borderBottom: "1px dashed #9ca3af", paddingBottom: 10 }}>
        {headerLogo ? (
          <img
            src={headerLogo}
            alt=""
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              objectFit: "cover",
              margin: "0 auto 8px",
              display: "block",
            }}
          />
        ) : null}
        <div style={{ fontSize: 15, fontWeight: 700, textTransform: "uppercase" }}>{headerName}</div>
        {headerAddr ? <div style={{ fontSize: 10, color: "#6b7280", marginTop: 4 }}>{headerAddr}</div> : null}
        {headerPhone ? <div style={{ fontSize: 10, color: "#6b7280" }}>{headerPhone}</div> : null}
        <div style={{ fontSize: 10, marginTop: 8, letterSpacing: "0.06em" }}>RESTAURANT RECEIPT</div>
      </div>

      <div style={{ marginBottom: 10, fontSize: 11 }}>
        <motionlessRow label="Bill #" value={bill?.bill_number ?? "—"} bold />
        <motionlessRow label="Order" value={order?.order_code ?? order?.id ?? "—"} />
        <motionlessRow label="Table / Room" value={orderTableLabel(order)} />
        <motionlessRow label="Server / Cashier" value={cashierName(order)} />
        <motionlessRow label="Date" value={fmtDate(bill?.created_at ?? order?.created_at)} />
        <motionlessRow label="Status" value={String(bill?.status ?? "—").toUpperCase()} />
      </div>

      <motionlessSection title="Line items">
        {items.length === 0 ? (
          <div style={{ color: "#6b7280", fontSize: 11 }}>No line items on record.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #e5e7eb" }}>
                <th style={{ textAlign: "left", padding: "4px 0", fontWeight: 600 }}>Item</th>
                <th style={{ textAlign: "center", padding: "4px 0", fontWeight: 600 }}>Qty</th>
                <th style={{ textAlign: "right", padding: "4px 0", fontWeight: 600 }}>Amt</th>
              </tr>
            </thead>
            <tbody>
              {items.map((line, i) => {
                const menu = line.menu_item ?? line.menuItem ?? {};
                const qty = Number(line.quantity ?? 1);
                const unit = Number(line.unit_price ?? line.price ?? menu.price ?? 0);
                const lineTotal = Number(line.subtotal ?? line.total ?? unit * qty);
                return (
                  <tr key={line.id ?? i} style={{ borderBottom: "1px dashed #f3f4f6" }}>
                    <td style={{ padding: "5px 0", verticalAlign: "top" }}>{menu.name ?? line.name ?? "Item"}</td>
                    <td style={{ padding: "5px 0", textAlign: "center" }}>{qty}</td>
                    <td style={{ padding: "5px 0", textAlign: "right" }}>{fmtMoney(lineTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </motionlessSection>

      <div style={{ marginTop: 12, borderTop: "1px dashed #9ca3af", paddingTop: 8 }}>
        <motionlessRow label="Subtotal" value={fmtMoney(bill?.subtotal)} />
        <motionlessRow label="Tax" value={fmtMoney(bill?.tax)} />
        {Number(bill?.discount) > 0 ? (
          <motionlessRow label="Discount" value={`-${fmtMoney(bill.discount)}`} />
        ) : null}
        <motionlessRow label="Total" value={fmtMoney(bill?.total)} bold topBorder />
      </div>

      <p style={{ textAlign: "center", fontSize: 10, color: "#9ca3af", marginTop: 16 }}>
        Thank you — enjoy your meal!
      </p>
    </div>
  );
}

function motionlessRow({ label, value, bold, topBorder }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 8,
        padding: "3px 0",
        borderTop: topBorder ? "1px solid #e5e7eb" : undefined,
        marginTop: topBorder ? 4 : undefined,
      }}
    >
      <span style={{ color: "#6b7280" }}>{label}</span>
      <span style={{ fontWeight: bold ? 700 : 400, textAlign: "right" }}>{value}</span>
    </div>
  );
}

function motionlessSection({ title, children }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "#9ca3af",
          marginBottom: 4,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}