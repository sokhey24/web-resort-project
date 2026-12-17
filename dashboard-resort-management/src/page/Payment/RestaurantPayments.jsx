import PaymentListPage from "./PaymentRecords";

export default function RestaurantPayments() {
  return <PaymentListPage source="restaurant" title="Restaurant Payment" />;
}

/** @deprecated Use default export RestaurantPayments */
export { RestaurantPayments as PaymentRestuarand };
