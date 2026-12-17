import { Link } from 'react-router-dom';
import { useGeneralBranding } from '../../hooks/useGeneralBranding.js';

/**
 * Solara brand mark — shared across header, footer, and auth pages.
 */
export function BrandLogo({
  to = '/',
  className = '',
  imgClassName = 'h-10 w-auto max-w-[160px] object-contain object-left',
  showWordmark = false,
  titleClassName = 'text-xl font-bold font-serif tracking-[0.2em] text-white',
  taglineClassName = 'text-[9px] uppercase tracking-[0.25em] text-gold-light -mt-1 font-sans',
  name = 'SOLARA',
  tagline = 'Resort & Spa',
  asLink = true,
  linkClassName = '',
  homeAriaLabel,
  imageAlt,
}) {
  const { logoUrl: settingsLogo } = useGeneralBranding();
  const resolvedLogo = settingsLogo || null;
  const content = (
    <span className={`inline-flex items-center gap-2.5 group tracking-tight ${className}`}>
      {resolvedLogo ? (
        <img
          src={resolvedLogo}
          alt={imageAlt || [name, tagline].filter(Boolean).join(' ') || 'Resort logo'}
          className={`shrink-0 group-hover:scale-[1.02] transition-transform ${imgClassName}`}
          width={160}
          height={40}
          decoding="async"
        />
      ) : null}
      {showWordmark && (
        <span className="flex flex-col text-left min-w-0">
          <span className={titleClassName}>{name}</span>
          <span className={taglineClassName}>{tagline}</span>
        </span>
      )}
    </span>
  );

  if (!asLink) {
    return content;
  }

  return (
    <Link
      to={to}
      className={`block min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 rounded-sm ${linkClassName}`}
      aria-label={
        homeAriaLabel ||
        [name, tagline].filter(Boolean).join(' ') ||
        'Resort home'
      }
    >
      {content}
    </Link>
  );
}
