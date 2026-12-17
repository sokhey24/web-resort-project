import { FALLBACK_LOGO_URL } from "../../store/useBrandingStore";

export default function ResortLogo({ src, alt = "Resort Logo", className }) {
  return (
    <img
      src={src || FALLBACK_LOGO_URL}
      alt={alt}
      className={className}
      onError={(event) => {
        const img = event.currentTarget;
        if (img.dataset.fallback === "1") return;
        img.dataset.fallback = "1";
        img.src = FALLBACK_LOGO_URL;
      }}
    />
  );
}
