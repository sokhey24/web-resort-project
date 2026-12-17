import { memo } from "react";
import RecentActivityFeed from "../../../components/dashboard/RecentActivityFeed";
import ListCardRecently from "../../customer/ListCardRecently";

function DashboardActivityLog({ activities, bookings, dark, showBookings }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
      {showBookings ? <ListCardRecently bookings={bookings} /> : null}
      <RecentActivityFeed activities={activities ?? []} dark={dark} />
    </div>
  );
}

export default memo(DashboardActivityLog);
