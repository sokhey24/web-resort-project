import { Navigate, useLocation } from "react-router-dom";
import { ProfileStore } from "../../store/ProfileStore";
import usePermission from "../../util/usePermission";
import RouteFallback from "./RouteFallback";

export default function ReportsPermissionRoute({ children }) {
  const { profile, isHydrated } = ProfileStore();
  const { canViewReports } = usePermission();
  const location = useLocation();

  // Never redirect (to /login or /403) before the persisted session has loaded.
  if (!isHydrated) return <RouteFallback />;

  if (!profile) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!canViewReports()) {
    return <Navigate to="/403" state={{ from: location }} replace />;
  }

  return children;
}
