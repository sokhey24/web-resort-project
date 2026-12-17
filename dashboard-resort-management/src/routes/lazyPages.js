import { lazyRetry } from "../util/lazyRetry";

// Auth
export const LoginPage = lazyRetry(() => import("../page/auth/LoginPage"));
export const RegisterPage = lazyRetry(() => import("../page/auth/RegisterPage"));
export const ProfileSetting = lazyRetry(() => import("../page/auth/ProfileAccount"));
export const ForgotPassword = lazyRetry(() => import("../page/auth/ForgotPassword"));
export const VerifyOtp = lazyRetry(() => import("../page/auth/VerifyOtp"));
export const ResetPassword = lazyRetry(() => import("../page/auth/ResetPassword"));

// Dashboard & reports
export const DashboardOverview = lazyRetry(() => import("../page/dashboard/DashboardOverview"));
export const Reports = lazyRetry(() => import("../page/reports/Reports"));

// Payments
export const PaymentRoom = lazyRetry(() => import("../page/Payment/PaymentRoom"));
export const RestaurantPayments = lazyRetry(() => import("../page/Payment/RestaurantPayments"));
export const PaymentRestuarand = RestaurantPayments;
export const InvoiceList = lazyRetry(() => import("../page/Payment/InvoiceList"));

// Room
export const Room = lazyRetry(() => import("../page/Room/Room"));
export const RoomStatus = lazyRetry(() => import("../page/Room/RoomStatus"));
export const OccupancyRate = lazyRetry(() => import("../page/Room/OccupancyRate"));
export const RoomTypes = lazyRetry(() => import("../page/Room/RoomTypes"));
export const CustomerReviewRoom = lazyRetry(() => import("../page/Room/CustomerReviewRoom"));

// Booking
export const Booking = lazyRetry(() => import("../page/booking/Booking"));
export const CheckinToday = lazyRetry(() => import("../page/booking/CheckinToday"));
export const CheckoutToday = lazyRetry(() => import("../page/booking/CheckoutToday"));
export const PendingBooking = lazyRetry(() => import("../page/booking/PendingBooking"));
export const RoomCalendar = lazyRetry(() => import("../page/booking/RoomCalendar"));

// Customer
export const CustomerManagement = lazyRetry(() => import("../page/customer/CustomerManagement"));

// Resort
export const ResortDashboard = lazyRetry(() => import("../page/resort/ResortDashboard"));
export const ResortInfo = lazyRetry(() => import("../page/resort/ResortInfo"));
export const Branch = lazyRetry(() => import("../page/resort/Branch"));
export const Facilities = lazyRetry(() => import("../page/resort/Facilities"));
export const Gallery = lazyRetry(() => import("../page/resort/Gallery"));
export const GuestInbox = lazyRetry(() => import("../page/resort/GuestInbox"));
export const UserGuests = lazyRetry(() => import("../page/resort/UserGuests"));

// Restaurant
export const RestaurantDashboard = lazyRetry(() => import("../page/restaurant/RestaurantDashboard"));
export const Menu = lazyRetry(() => import("../page/restaurant/Menu"));
export const FoodCategory = lazyRetry(() => import("../page/restaurant/FoodCategory"));
export const TableReservation = lazyRetry(() => import("../page/restaurant/TableReservation"));
export const FoodOrder = lazyRetry(() => import("../page/restaurant/FoodOrder"));
export const Billing = lazyRetry(() => import("../page/restaurant/Billing"));
export const RestaurantStaff = lazyRetry(() => import("../page/restaurant/RestaurantStaff"));
export const DishReviews = lazyRetry(() => import("../page/restaurant/DishReviews"));

// User management
export const Employees = lazyRetry(() => import("../page/User_Management/Employees"));
export const UserManagement = lazyRetry(() => import("../page/User_Management/User_Management"));
export const Role = lazyRetry(() => import("../page/User_Management/Role"));
export const Permission = lazyRetry(() => import("../page/User_Management/Permission"));
export const AuditLogPage = lazyRetry(() => import("../page/User_Management/AuditLogPage"));
export const NotFound = lazyRetry(() => import("../page/NotFound"));
export const UserPermissionPanel = lazyRetry(() => import("../page/User_Management/UserPermissionPanel"));

// Manager system
export const Manage_Resort = lazyRetry(() => import("../page/ManagerSystem/Manage_Resort"));
export const ManageRestaurant = lazyRetry(() => import("../page/ManagerSystem/ManageRestaurant"));
export const Manage_restaurand = ManageRestaurant;
export const Manage_SolaraActivities = lazyRetry(() => import("../page/ManagerSystem/Manage_SolaraActivities"));
export const CouponManagement = lazyRetry(() => import("../page/ManagerSystem/CouponManagement"));

// Settings
export const GeneralSettings = lazyRetry(() => import("../page/Settings/General_Settings"));
export const LegalPolicySettings = lazyRetry(() => import("../page/Settings/LegalPolicySettings"));
export const Notification = lazyRetry(() => import("../page/Settings/Notification"));
export const NotificationPage = lazyRetry(() => import("../pages/Notifications/NotificationPage"));
export const AccessDenied = lazyRetry(() => import("../page/errors/AccessDenied"));
