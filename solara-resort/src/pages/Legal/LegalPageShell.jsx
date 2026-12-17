import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { easeLuxury } from '../../motion/presets.js';
import { resolveStorageUrl } from '../../util/media.js';
import { useApp } from '../../context/AppContext.jsx';
import { ROUTES } from '../../config/routes.js';

/**
 * Shared layout for Terms / Privacy / Cancellation pages.
 * Optional CMS cover image behind the hero with luxury dark overlay.
 */
export function LegalPageShell({
  title,
  subtitle,
  updatedLabel,
  coverImage,
  children,
  relatedLinks = [],
}) {
  const { t, language } = useApp();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const heroBg = resolveStorageUrl(coverImage);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 2) {
      navigate(-1);
    } else {
      navigate(ROUTES.home);
    }
  };

  const heroBadge = t('legal.badge');
  const heroSectionStyle = {
    paddingTop: 'calc(var(--site-header-height, 68px) + 24px)',
    ...(heroBg
      ? {
          backgroundImage: `url(${heroBg})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
  };

  return (
    <div className="w-full min-h-screen bg-bg text-text">
      <header className="relative overflow-hidden border-b border-border">
        <section
          className="relative pb-16 md:pb-page-safe px-4 text-center overflow-hidden bg-stone-950 transition-[padding] duration-200"
          style={heroSectionStyle}
        >
          {!heroBg && (
            <>
              <div
                className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-[#1a1510]"
                aria-hidden
              />
              <div
                className="absolute inset-0 opacity-[0.18] bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-gold/40 via-transparent to-transparent"
                aria-hidden
              />
            </>
          )}

          {heroBg && (
            <>
              <div className="absolute inset-0 bg-stone-950/80" aria-hidden />
              <div
                className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/85 to-stone-950/60"
                aria-hidden
              />
              <div
                className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(217,119,6,0.12)_0%,transparent_70%)] pointer-events-none"
                aria-hidden
              />
            </>
          )}

          <div className="relative z-20 max-w-5xl mx-auto flex items-center justify-start mb-6 px-4 sm:px-6 text-left">
            <button
              type="button"
              data-pill="true"
              onClick={handleBack}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-stone-900/80 hover:bg-stone-900 text-stone-300 hover:text-amber-300 border border-stone-800 hover:border-amber-500/50 backdrop-blur-md text-xs md:text-sm font-medium tracking-wide whitespace-nowrap leading-normal transition-all duration-200 shadow-xl cursor-pointer group select-none"
              aria-label={t('legal.backButton')}
            >
              <ArrowLeft
                className="w-4 h-4 text-amber-400 transition-transform duration-200 group-hover:-translate-x-1 flex-shrink-0"
                aria-hidden
              />
              <span className={language === 'km' ? 'font-sans' : undefined}>{t('legal.backButton')}</span>
            </button>
          </div>

          <div className="relative z-10 max-w-3xl mx-auto pb-4 sm:pb-6">
            <motion.div
              initial={{ opacity: 0, y: reduced ? 0 : 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0.2 : 0.55, ease: easeLuxury }}
              className="space-y-4"
            >
              {heroBadge && (
                <p className="text-xs uppercase tracking-widest text-amber-400/90 font-medium select-none">
                  {heroBadge}
                </p>
              )}
              <h1 className="font-serif text-3xl md:text-5xl text-stone-100 font-normal tracking-wide leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-sm md:text-base text-stone-300 font-light leading-relaxed max-w-2xl mx-auto">
                  {subtitle}
                </p>
              )}
              {updatedLabel && (
                <p className="text-[11px] text-stone-400/80 tracking-wide pt-1">{updatedLabel}</p>
              )}
            </motion.div>
          </div>
        </section>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <article className="legal-prose space-y-10 text-sm sm:text-[15px] leading-relaxed text-text-secondary">
          {children}
        </article>

        {relatedLinks.length > 0 && (
          <nav
            aria-label="Related policies"
            className="mt-14 pt-8 border-t border-border flex flex-wrap gap-x-6 gap-y-2 text-xs"
          >
            {relatedLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="text-gold hover:underline underline-offset-4"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

export function LegalSection({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-xl text-text font-semibold tracking-tight">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}