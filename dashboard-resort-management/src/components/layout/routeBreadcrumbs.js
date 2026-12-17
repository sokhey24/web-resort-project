/** Human-readable labels for backoffice path segments (lowercase keys). */
const SEGMENT_LABELS = {
  dashboard: "Dashboard",
  reports: "Reports",
  profile: "Profile",
  manager: "Manager System",
  resort: "Resort",
  restaurant: "Restaurant",
  booking: "Bookings",
  bookings: "All Bookings",
  checkin: "Check-in",
  checkout: "Check-out",
  "room-calendar": "Room Calendar",
  pending: "Pending Bookings",
  room: "Rooms",
  list: "Room List",
  type: "Room Types",
  types: "Room Types",
  status: "Room Status",
  occupancy: "Occupancy",
  reviews: "Reviews",
  payments: "Payments",
  invoices: "Invoices",
  billing: "Billing",
  order: "Food Orders",
  menu: "Menu",
  category: "Categories",
  table: "Tables",
  staff: "Staff",
  guests: "Guests",
  inform: "Brand Overview",
  branch: "Branches",
  facilities: "Facilities",
  gallery: "Gallery",
  "guest-inbox": "Guest Inbox",
  user_management: "User Management",
  employees: "Staff & Employees",
  users_management: "Users",
  users: "Users",
  role: "Roles",
  permission: "Permissions",
  "audit-logs": "Audit Logs",
  customer: "Customers",
  settings: "Settings",
  general_settings: "General Settings",
  notification: "Notifications",
  notifications: "Notifications",
  "legal-policies": "Legal & Policies",
  "guest-permissions": "Guest Permissions",
  coupons: "Coupons",
  website: "Website Content",
  "solara-activities": "Activities Catalog",
};

function titleCase(segment) {
  return segment
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * @param {string} pathname — react-router location.pathname
 * @returns {{ title: string, path?: string }[]}
 */
export function buildRouteBreadcrumbs(pathname) {
  const normalized = (pathname || "/").replace(/\/+$/, "") || "/";
  const items = [{ title: "Home", path: "/dashboard" }];

  if (normalized === "/" || normalized === "/dashboard") {
    return items;
  }

  const parts = normalized.split("/").filter(Boolean);
  let acc = "";

  for (const part of parts) {
    acc += `/${part}`;
    if (/^\d+$/.test(part) || /^[0-9a-f-]{36}$/i.test(part)) {
      items.push({ title: `Record ${part}` });
      continue;
    }
    let label = SEGMENT_LABELS[part] ?? titleCase(part);
    if (parts[0] === "restaurant" && part === "reviews") {
      label = "Dish Reviews";
    }
    const isLast = part === parts[parts.length - 1];
    items.push(isLast ? { title: label } : { title: label, path: acc });
  }

  return items;
}