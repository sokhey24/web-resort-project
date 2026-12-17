import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import { resolveBrandWordmark, resolveContactDetails } from '../../util/marketingContent.js';
import { SITE_CONTACT } from '../../constants/siteContact.js';
import { ROUTES } from '../../config/routes.js';

export const Footer = () => {
  const currentYear = new Date().getFullYear();
  const { t, language } = useApp();
  const { grouped } = useWebsiteContent();

  const contact = useMemo(
    () => resolveContactDetails(grouped, { t, language, siteContact: SITE_CONTACT }),
    [grouped, t, language]
  );
  const brandWordmark = useMemo(
    () => resolveBrandWordmark(grouped, { t, language }),
    [grouped, t, language]
  );

  const copyrightLine =
    contact.copyright ||
    `© ${currentYear} ${t('brand.name', 'Solara')} Resort & Spa Group. ${t('footer.rights', 'All rights reserved.')}`;

  return (
    <footer className="w-full bg-bg-secondary border-t border-border text-text-secondary pt-16 pb-12 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-10 lg:gap-8 mb-12">
          <div className="lg:col-span-2 space-y-4">
            <BrandLogo
              to="/"
              showWordmark
              name={brandWordmark.name}
              tagline={brandWordmark.tagline}
              titleClassName="text-xl font-bold font-serif tracking-[0.2em] text-text"
              taglineClassName="text-[9px] uppercase tracking-[0.25em] text-gold -mt-1 font-sans"
              imgClassName="h-10 w-auto max-w-[52px] object-contain object-left"
              imageAlt={brandWordmark.displayName}
              homeAriaLabel={brandWordmark.homeAriaLabel}
            />
            <p className="text-xs text-muted leading-relaxed max-w-sm">
              {t(
                'home.heroSubtitle',
                'An architectural celebration of barefoot luxury, mindful heritage, and pristine Southeast Asian sanctuaries across Koh Rong, Siem Reap, Bokor Highlands, and Kep Bay.'
              )}
            </p>
            {(contact.checkIn || contact.checkOut) && (
              <p className="text-[11px] text-muted">
                {t('footer.checkIn', 'Check-in')}: {contact.checkIn} · {t('footer.checkOut', 'Check-out')}:{' '}
                {contact.checkOut}
              </p>
            )}
            <div className="flex items-center gap-2 text-xs text-gold font-medium pt-2">
              <Sparkles className="w-4 h-4" />
              <span>{t('brand.winner', 'World Luxury Hotel Awards 2026 Winner')}</span>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
              {t('nav.branches', 'Our Locations')} & {t('nav.rooms', 'Rooms')}
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to={ROUTES.facilities} className="hover:text-gold transition-colors">
                  {t('branches.pageTitle', 'All Branch Sanctuaries')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.rooms} className="hover:text-gold transition-colors">
                  {t('rooms.pageTitle', 'Villas & Quarters')}
                </Link>
              </li>
              <li>
                <Link to="/facilities?destination=Koh+Rong" className="hover:text-gold transition-colors">
                  {t('footer.branchKohRong')}
                </Link>
              </li>
              <li>
                <Link to="/facilities?destination=Siem+Reap" className="hover:text-gold transition-colors">
                  {t('footer.branchSiemReap')}
                </Link>
              </li>
              <li>
                <Link to="/facilities?destination=Kampot" className="hover:text-gold transition-colors">
                  {t('footer.branchKampot')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
              {t('nav.activities', 'Experience')}
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to={ROUTES.dining} className="hover:text-gold transition-colors">
                  {t('nav.dining', 'Fine Dining & Cellars')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.services} className="hover:text-gold transition-colors">
                  {t('nav.services', 'Lotus Flower Spa')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.activities} className="hover:text-gold transition-colors">
                  {t('nav.activities', 'Catamaran & Diving')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.gallery} className="hover:text-gold transition-colors">
                  {t('nav.gallery', 'Photography Gallery')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.about} className="hover:text-gold transition-colors">
                  {t('nav.about', 'Our Heritage & Vision')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
              {t('footer.legalHeading', 'Legal & Policies')}
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to={ROUTES.privacy} className="hover:text-gold transition-colors">
                  {t('footer.privacy', 'Privacy Policy')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.terms} className="hover:text-gold transition-colors">
                  {t('footer.terms', 'Terms & Conditions')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.cancellationPolicy} className="hover:text-gold transition-colors">
                  {t('footer.cancellation', 'Cancellation & Refund Policy')}
                </Link>
              </li>
              <li>
                <Link to={ROUTES.bookingLookup} className="hover:text-gold transition-colors">
                  {t('footer.lookup', 'Find My Reservation')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
              {t('nav.contact', 'Concierge')}
            </h4>
            <div className="space-y-2.5 text-xs text-muted">
              <p className="text-xs text-muted leading-relaxed">
                {t(
                  'footer.conciergeBlurb',
                  'Reach our guest concierge team for reservations, transfers, and bespoke experiences.'
                )}
              </p>
              <p>
                <a href={contact.phoneHref} className="hover:text-gold transition-colors block">
                  {contact.phonePrimary}
                </a>
                {contact.phoneSecondary && (
                  <span className="block text-[11px] mt-0.5">{contact.phoneSecondary}</span>
                )}
              </p>
              <p>
                <a href={contact.emailHref} className="hover:text-gold transition-colors">
                  {contact.emailPrimary}
                </a>
                {contact.emailSecondary && (
                  <span className="block text-[11px] mt-0.5">{contact.emailSecondary}</span>
                )}
              </p>
              {contact.address && <p className="text-[11px]">{contact.address}</p>}
              <div className="flex flex-wrap gap-3 pt-1">
                {contact.facebookUrl && (
                  <a
                    href={contact.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-gold hover:underline"
                  >
                    Facebook
                  </a>
                )}
                {contact.telegramUrl && (
                  <a
                    href={contact.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-gold hover:underline"
                  >
                    Telegram
                  </a>
                )}
                {contact.instagramUrl && (
                  <a
                    href={contact.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-gold hover:underline"
                  >
                    Instagram
                  </a>
                )}
              </div>
              <Link
                to={ROUTES.contact}
                className="inline-flex items-center gap-2 text-gold hover:underline text-xs font-medium pt-1"
              >
                <Mail className="w-3.5 h-3.5" />
                {t('nav.contact', 'Contact Concierge')}
              </Link>
            </div>
          </div>
        </div>

        <div className="py-6 border-t border-border flex flex-wrap items-center justify-between gap-4 text-xs text-muted">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-medium text-text-secondary">
              {t('footer.acceptedPayments', 'Accepted Payments:')}
            </span>
            <div className="flex items-center gap-2 font-medium">
              <span className="bg-surface px-2 py-0.5 rounded border border-border text-[10px] text-gold font-bold">
                KHQR (Bakong)
              </span>
              <span className="bg-surface px-2 py-0.5 rounded border border-border text-[10px]">
                Visa / Mastercard
              </span>
              <span className="bg-surface px-2 py-0.5 rounded border border-border text-[10px]">
                Wing / ABA Pay
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>{t('footer.ssl', 'Verified 256-bit SSL Secure Booking')}</span>
            </span>
          </div>
        </div>

        <div className="pt-6 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-muted">
          <p>{copyrightLine}</p>
          <Link to={ROUTES.contact} className="hover:text-gold transition-colors">
            {t('footer.support', 'Guest Support')}
          </Link>
        </div>
      </div>
    </footer>
  );
};
