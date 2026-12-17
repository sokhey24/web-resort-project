import { MdLogin } from "react-icons/md";
import AuthPortalTab from "./AuthPortalTab";

/** Guest-website CMS tab: Sign in & Register portal cover */
export const AUTH_PORTAL_TAB_META = {
  key: "auth",
  label: "Sign in & Register",
  guestNav: "Resident portal",
  route: "/login",
  icon: MdLogin,
  description:
    "Shared full-screen background on sign-in, registration, and password recovery on the guest website.",
};

export const AUTH_TAB_PREVIEW_PATH = "/login";

export const AUTH_TAB_PREVIEW_OPTIONS = [
  { path: "/login", label: "Preview Sign In" },
  { path: "/register", label: "Preview Register" },
  { path: "/forgot-password", label: "Preview Forgot password" },
];

export { AuthPortalTab };