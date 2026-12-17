import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useBrandingStore } from "../../store/useBrandingStore";
import ResortLogo from "../brand/ResortLogo";

export default function AuthNavbar() {
  const resortName = useBrandingStore((s) => s.resortName);
  const logoUrl = useBrandingStore((s) => s.logoUrl);
  const refreshBranding = useBrandingStore((s) => s.refreshBranding);

  useEffect(() => {
    refreshBranding();
  }, [refreshBranding]);

  return (
    <div className="fixed top-0 left-0 right-0 z-[1000] h-[60px] bg-[rgba(15,39,68,0.85)] backdrop-blur-[10px] flex items-center justify-between px-8 shadow-[0_2px_12px_rgba(0,0,0,0.3)]">

      <div className="flex items-center gap-4.5">
        <ResortLogo src={logoUrl} alt="logo" className="w-9 h-9 rounded-full object-cover border-2 border-white/30" />
        <div>
          <div className="text-white font-bold text-[15px] leading-tight">{resortName}</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Link to="/login">
          <div className="px-5 py-[7px] rounded-lg font-semibold text-sm border border-white/40 bg-white text-[#102A43] transition-all duration-200">
            Sign In
          </div>
        </Link>
      </div>
    </div>
  );
}
