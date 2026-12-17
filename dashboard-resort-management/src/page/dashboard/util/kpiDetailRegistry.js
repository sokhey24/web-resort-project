import { withBranchScope } from "../../../util/withBranchScope";

/**
 * Maps Overview KPI keys to drill-down APIs, table columns, and module routes.
 */
export const KPI_DETAIL_REGISTRY = {
  total_resorts: {
    title: "Resorts Overview",
    apiEndpoint: "admin/resorts",
    targetRoute: "/manager/resort",
    permission: "admin.resorts.view",
    columns: [
      { title: "Resort Name", dataIndex: "name", key: "name" },
      { title: "Code", dataIndex: "code", key: "code" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  total_branches: {
    title: "Branches Directory",
    apiEndpoint: "admin/branches",
    targetRoute: "/resort/branch",
    permission: "admin.resorts.view",
    columns: [
      { title: "Branch Name", dataIndex: "name", key: "name" },
      { title: "City", dataIndex: "city", key: "city" },
      { title: "Phone", dataIndex: "phone", key: "phone" },
      { title: "Rooms", dataIndex: "rooms_count", key: "rooms_count" },
    ],
  },
  total_rooms: {
    title: "Rooms Inventory",
    apiEndpoint: "admin/rooms",
    targetRoute: "/room/list",
    permission: "resort.rooms.view",
    columns: [
      { title: "Room Number", dataIndex: "room_number", key: "room_number" },
      { title: "Type", dataIndex: ["room_type", "name"], key: "type" },
      { title: "Status", dataIndex: "status", key: "status" },
      { title: "Price/Night", dataIndex: "price_per_night", key: "price" },
    ],
  },
  total_bookings: {
    title: "Bookings in Period",
    apiEndpoint: "admin/bookings",
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    appliesDateFilter: true,
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      {
        title: "Dates",
        key: "dates",
        render: (_, r) => {
          const inDt = r.check_in ? String(r.check_in).slice(0, 10) : "—";
          const outDt = r.check_out ? String(r.check_out).slice(0, 10) : "—";
          return `${inDt} → ${outDt}`;
        },
      },
      { title: "Status", dataIndex: "status", key: "status" },
      { title: "Total", dataIndex: "total_amount", key: "total" },
    ],
  },
  total_guests: {
    title: "Registered Guests",
    apiEndpoint: "admin/guests",
    targetRoute: "/customer",
    permission: "resort.guests.view",
    paginated: false,
    columns: [
      { title: "Name", dataIndex: "name", key: "name" },
      { title: "Email", dataIndex: "email", key: "email" },
      { title: "Phone", dataIndex: "phone", key: "phone" },
    ],
  },
  total_revenue: {
    title: "Revenue Payments",
    apiEndpoint: "admin/payments",
    targetRoute: "/resort/payments",
    permissions: ["resort.payments.view", "payments.view", "admin.reports.view"],
    appliesDateFilter: true,
    defaultParams: { status: "paid" },
    columns: [
      { title: "Amount", dataIndex: "paid_amount", key: "paid_amount" },
      { title: "Method", dataIndex: "payment_method", key: "payment_method" },
      { title: "Paid at", dataIndex: "paid_at", key: "paid_at" },
      { title: "Booking", dataIndex: ["booking", "booking_code"], key: "booking" },
    ],
  },
  restaurant_orders: {
    title: "Food Orders in Period",
    apiEndpoint: "admin/food-orders",
    targetRoute: "/restaurant/order",
    permissions: ["restaurant.orders.view", "restaurant.dashboard.view"],
    appliesDateFilter: true,
    paginated: false,
    clientDateField: "created_at",
    columns: [
      {
        title: "Order Code",
        dataIndex: "order_code",
        key: "code",
        render: (code, r) => code || `#${r.id}`,
      },
      {
        title: "Customer",
        key: "customer",
        render: (_, r) => r.user?.name || "Walk-in Guest",
      },
      {
        title: "Total Amount",
        dataIndex: "total",
        key: "total",
        render: (val) => `$${Number(val || 0).toFixed(2)}`,
      },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  current_stays: {
    title: "In-House Stays (Currently Checked In)",
    apiEndpoint: "admin/bookings",
    defaultParams: { status: "checked_in" },
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    columns: [
      { title: "Booking Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest Name", dataIndex: ["user", "name"], key: "guest" },
      {
        title: "Room",
        key: "room",
        render: (_, r) =>
          Array.isArray(r.rooms) && r.rooms.length
            ? r.rooms.map((room) => room.room_number).join(", ")
            : "—",
      },
      {
        title: "Check-out Date",
        key: "checkout",
        render: (_, r) => (r.check_out ? String(r.check_out).slice(0, 10) : "—"),
      },
    ],
  },
  occupancy_rate: {
    title: "Room Occupancy & Status Breakdown",
    strategy: "in_memory_room_stats",
    targetRoute: "/room/status",
    permission: "resort.rooms.view",
    columns: [
      { title: "Room Status", dataIndex: "status", key: "status" },
      { title: "Count", dataIndex: "count", key: "count" },
      { title: "Percentage", dataIndex: "percentage", key: "percentage" },
    ],
  },
  pending_payments: {
    title: "Outstanding Balance",
    apiEndpoint: "admin/bookings",
    defaultParams: { has_balance: "1" },
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    paginated: false,
    postFetchFilter: (rows) =>
      (Array.isArray(rows) ? rows : []).filter((r) => Number(r.balance_due ?? 0) > 0.009),
    columns: [
      { title: "Booking Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Status", dataIndex: "status", key: "status" },
      {
        title: "Balance Due",
        dataIndex: "balance_due",
        key: "balance",
        render: (val) => `$${Number(val || 0).toFixed(2)}`,
      },
    ],
  },
  today_checkins: {
    title: "Today's Check-ins",
    apiEndpoint: "admin/bookings",
    defaultParams: { filter: "checkin_today" },
    targetRoute: "/booking/checkin",
    permission: "resort.bookings.view",
    paginated: false,
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      {
        title: "Room",
        key: "room",
        render: (_, r) =>
          Array.isArray(r.rooms) && r.rooms.length
            ? r.rooms.map((room) => room.room_number).join(", ")
            : "—",
      },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  today_checkouts: {
    title: "Today's Check-outs",
    apiEndpoint: "admin/bookings",
    defaultParams: { filter: "checkout_today" },
    targetRoute: "/booking/checkout",
    permission: "resort.bookings.view",
    paginated: false,
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      {
        title: "Room",
        key: "room",
        render: (_, r) =>
          Array.isArray(r.rooms) && r.rooms.length
            ? r.rooms.map((room) => room.room_number).join(", ")
            : "—",
      },
      { title: "Balance Due", dataIndex: "balance_due", key: "balance" },
    ],
  },
  rooms_available: {
    title: "Available Rooms",
    apiEndpoint: "admin/rooms",
    defaultParams: { status: "available" },
    targetRoute: "/room/list",
    permission: "resort.rooms.view",
    columns: [
      { title: "Room Number", dataIndex: "room_number", key: "room_number" },
      { title: "Type", dataIndex: ["room_type", "name"], key: "type" },
      { title: "Rate", dataIndex: "price_per_night", key: "rate" },
    ],
  },
  rooms_occupied: {
    title: "Occupied Rooms",
    apiEndpoint: "admin/rooms",
    defaultParams: { status: "occupied" },
    targetRoute: "/room/status",
    permission: "resort.rooms.view",
    columns: [
      { title: "Room Number", dataIndex: "room_number", key: "room_number" },
      { title: "Type", dataIndex: ["room_type", "name"], key: "type" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  rooms_reserved: {
    title: "Reserved Rooms",
    apiEndpoint: "admin/rooms",
    defaultParams: { status: "reserved" },
    targetRoute: "/room/status",
    permission: "resort.rooms.view",
    columns: [
      { title: "Room Number", dataIndex: "room_number", key: "room_number" },
      { title: "Type", dataIndex: ["room_type", "name"], key: "type" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  rooms_maintenance: {
    title: "Rooms in Maintenance",
    apiEndpoint: "admin/rooms",
    defaultParams: { status: "maintenance" },
    targetRoute: "/room/status",
    permission: "resort.rooms.view",
    columns: [
      { title: "Room Number", dataIndex: "room_number", key: "room_number" },
      { title: "Type", dataIndex: ["room_type", "name"], key: "type" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  pending_bookings: {
    title: "Pending Bookings",
    apiEndpoint: "admin/bookings",
    defaultParams: { status: "pending" },
    targetRoute: "/booking/pending",
    permission: "resort.bookings.view",
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Check-in", dataIndex: "check_in", key: "check_in" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  active_bookings: {
    title: "Active Bookings",
    apiEndpoint: "admin/bookings",
    postFetchFilter: (rows) =>
      rows.filter((b) => ["confirmed", "checked_in"].includes(b.status)),
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Status", dataIndex: "status", key: "status" },
      { title: "Total", dataIndex: "total_amount", key: "total" },
    ],
  },
  bookings_confirmed: {
    title: "Confirmed Reservations",
    apiEndpoint: "admin/bookings",
    defaultParams: { status: "confirmed" },
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    appliesDateFilter: true,
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Check-in", dataIndex: "check_in", key: "check_in" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  bookings_pending: {
    title: "Pending Reservations",
    apiEndpoint: "admin/bookings",
    defaultParams: { status: "pending" },
    targetRoute: "/booking/pending",
    permission: "resort.bookings.view",
    appliesDateFilter: true,
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Check-in", dataIndex: "check_in", key: "check_in" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  bookings_cancelled: {
    title: "Cancelled Reservations",
    apiEndpoint: "admin/bookings",
    defaultParams: { status: "cancelled" },
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    appliesDateFilter: true,
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Check-in", dataIndex: "check_in", key: "check_in" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  revenue_today: {
    title: "Today's Revenue (Payments)",
    apiEndpoint: "admin/payments",
    defaultParams: { status: "paid" },
    targetRoute: "/resort/payments",
    permissions: ["resort.payments.view", "payments.view", "admin.reports.view"],
    appliesDateFilter: true,
    columns: [
      { title: "Amount", dataIndex: "paid_amount", key: "paid_amount" },
      { title: "Method", dataIndex: "payment_method", key: "payment_method" },
      { title: "Paid at", dataIndex: "paid_at", key: "paid_at" },
    ],
  },
  revenue_total: {
    title: "Resort Revenue (Payments)",
    apiEndpoint: "admin/payments",
    defaultParams: { status: "paid" },
    targetRoute: "/resort/payments",
    permissions: ["resort.payments.view", "payments.view", "admin.reports.view"],
    columns: [
      { title: "Amount", dataIndex: "paid_amount", key: "paid_amount" },
      { title: "Method", dataIndex: "payment_method", key: "payment_method" },
      { title: "Paid at", dataIndex: "paid_at", key: "paid_at" },
    ],
  },
  outstanding_balance: {
    title: "Outstanding Balances",
    apiEndpoint: "admin/bookings",
    defaultParams: { has_balance: "1" },
    targetRoute: "/booking/bookings",
    permission: "resort.bookings.view",
    paginated: false,
    postFetchFilter: (rows) =>
      (Array.isArray(rows) ? rows : []).filter((r) => Number(r.balance_due ?? 0) > 0.009),
    columns: [
      { title: "Code", dataIndex: "booking_code", key: "code" },
      { title: "Guest", dataIndex: ["user", "name"], key: "guest" },
      { title: "Balance Due", dataIndex: "balance_due", key: "balance" },
    ],
  },
  pending_food_orders: {
    title: "Pending Food Orders",
    apiEndpoint: "admin/food-orders",
    defaultParams: { status: "pending" },
    targetRoute: "/restaurant/order",
    permissions: ["restaurant.orders.view", "restaurant.dashboard.view"],
    paginated: false,
    columns: [
      { title: "Order ID", dataIndex: "id", key: "id" },
      { title: "Table", dataIndex: ["restaurant_table", "table_number"], key: "table" },
      {
        title: "Total",
        dataIndex: "total",
        key: "total",
        render: (val) => `$${Number(val || 0).toFixed(2)}`,
      },
      { title: "Time", dataIndex: "created_at", key: "time" },
    ],
  },
  orders_today: {
    title: "Food Orders Today",
    apiEndpoint: "admin/food-orders",
    targetRoute: "/restaurant/order",
    permissions: ["restaurant.orders.view", "restaurant.dashboard.view"],
    paginated: false,
    postFetchFilter: (rows) => {
      const today = new Date().toISOString().slice(0, 10);
      return rows.filter((r) => String(r.created_at ?? "").slice(0, 10) === today);
    },
    columns: [
      { title: "Order ID", dataIndex: "id", key: "id" },
      { title: "Table", dataIndex: ["restaurant_table", "table_number"], key: "table" },
      { title: "Status", dataIndex: "status", key: "status" },
      {
        title: "Total",
        dataIndex: "total",
        key: "total",
        render: (val) => `$${Number(val || 0).toFixed(2)}`,
      },
    ],
  },
  completed_orders: {
    title: "Completed Food Orders",
    apiEndpoint: "admin/food-orders",
    defaultParams: { status: "completed" },
    targetRoute: "/restaurant/order",
    permissions: ["restaurant.orders.view", "restaurant.dashboard.view"],
    paginated: false,
    columns: [
      { title: "Order ID", dataIndex: "id", key: "id" },
      { title: "Table", dataIndex: ["restaurant_table", "table_number"], key: "table" },
      {
        title: "Total",
        dataIndex: "total",
        key: "total",
        render: (val) => `$${Number(val || 0).toFixed(2)}`,
      },
      { title: "Time", dataIndex: "created_at", key: "time" },
    ],
  },
  tables_available: {
    title: "Available Tables",
    apiEndpoint: "admin/restaurant-tables",
    defaultParams: { status: "available" },
    targetRoute: "/restaurant/table",
    permissions: ["restaurant.tables.view", "restaurant.dashboard.view"],
    paginated: false,
    columns: [
      { title: "Table", dataIndex: "table_number", key: "table_number" },
      { title: "Capacity", dataIndex: "capacity", key: "capacity" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  tables_occupied: {
    title: "Occupied Tables",
    apiEndpoint: "admin/restaurant-tables",
    defaultParams: { status: "occupied" },
    targetRoute: "/restaurant/table",
    permissions: ["restaurant.tables.view", "restaurant.dashboard.view"],
    paginated: false,
    columns: [
      { title: "Table", dataIndex: "table_number", key: "table_number" },
      { title: "Capacity", dataIndex: "capacity", key: "capacity" },
      { title: "Status", dataIndex: "status", key: "status" },
    ],
  },
  reservations_today: {
    title: "Table Reservations Today",
    apiEndpoint: "admin/table-reservations",
    targetRoute: "/restaurant/table",
    permissions: ["restaurant.tables.view", "restaurant.dashboard.view"],
    paginated: false,
    postFetchFilter: (rows) => {
      const today = new Date().toISOString().slice(0, 10);
      return rows.filter((r) => String(r.reserved_at ?? r.created_at ?? "").slice(0, 10) === today);
    },
    columns: [
      { title: "Guest", dataIndex: "guest_name", key: "guest" },
      { title: "Table", dataIndex: ["restaurant_table", "table_number"], key: "table" },
      { title: "Reserved at", dataIndex: "reserved_at", key: "reserved_at" },
    ],
  },
  total_users: {
    title: "System Users",
    apiEndpoint: "admin/users",
    targetRoute: "/user_management/employees",
    permission: "admin.users.view",
    paginated: false,
    columns: [
      { title: "Name", dataIndex: "name", key: "name" },
      { title: "Email", dataIndex: "email", key: "email" },
      { title: "Role", dataIndex: ["roles", 0, "name"], key: "role" },
    ],
  },
  total_menu_items: {
    title: "Menu Items",
    apiEndpoint: "admin/menu-items",
    targetRoute: "/restaurant/category",
    permissions: ["restaurant.dashboard.view", "admin.restaurant.view", "admin.restaurand.view"],
    paginated: false,
    columns: [
      { title: "Item", dataIndex: "name", key: "name" },
      { title: "Category", dataIndex: ["category", "name"], key: "category" },
      { title: "Price", dataIndex: "price", key: "price" },
    ],
  },
  restaurant_revenue_today: {
    title: "Restaurant Revenue Today",
    apiEndpoint: "admin/payments",
    defaultParams: { status: "paid", source: "restaurant" },
    targetRoute: "/restaurant/payments",
    permissions: ["restaurant.payments.view", "payments.view", "restaurant.dashboard.view"],
    appliesDateFilter: true,
    columns: [
      { title: "Amount", dataIndex: "paid_amount", key: "paid_amount" },
      { title: "Method", dataIndex: "payment_method", key: "payment_method" },
      { title: "Paid at", dataIndex: "paid_at", key: "paid_at" },
    ],
  },
  restaurant_total_revenue: {
    title: "Restaurant Total Revenue",
    apiEndpoint: "admin/payments",
    defaultParams: { status: "paid", source: "restaurant" },
    targetRoute: "/restaurant/payments",
    permissions: ["restaurant.payments.view", "payments.view", "restaurant.dashboard.view"],
    columns: [
      { title: "Amount", dataIndex: "paid_amount", key: "paid_amount" },
      { title: "Method", dataIndex: "payment_method", key: "payment_method" },
      { title: "Paid at", dataIndex: "paid_at", key: "paid_at" },
    ],
  },
};

export function getKpiConfig(metricKey) {
  return KPI_DETAIL_REGISTRY[metricKey] ?? null;
}

/**
 * Resolve KPI list URL (dynamic endpoint or static path) with branch scope applied.
 */
export function resolveKpiFetchTarget(config, params, branchId) {
  const path =
    typeof config?.endpoint === "function"
      ? config.endpoint(params)
      : config?.apiEndpoint;

  if (!path) {
    return { url: null, queryParams: null };
  }

  return {
    url: withBranchScope(path, branchId),
    queryParams: typeof config?.endpoint === "function" ? null : params,
  };
}
