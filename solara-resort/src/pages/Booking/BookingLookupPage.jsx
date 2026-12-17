import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  Search,
  Mail,
  Phone,
  CalendarDays,
  MapPin,
  BedDouble,
  Users,
  FileText,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { lookupBookingByReference } from '../../services/api/bookingApi.js';
import { easeLuxury } from '../../motion/presets.js';
import { ROUTES } from '../../config/routes.js';
import { lookupResultIsReconciling, lookupStatusMeta } from '../../util/lookupStatusMeta.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { Spinner } from '../../components/common/Spinner.jsx';

const INPUT_BASE =
  'w-full py-3 bg-bg border border-border rounded-[var(--radius-input)] text-text text-base sm:text-sm placeholder:text-muted focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 transition-all duration-200';

/** Booking reference — no leading icon (avoids # clutter in the field). */
const INPUT_CLASS_PLAIN = `${INPUT_BASE} px-4`;

/** Contact field — mail icon inset on the left. */
const INPUT_CLASS_ICON = `${INPUT_BASE} pl-10 pr-4`;

function villaTitle(result) {
  if (!Array.isArray(result?.rooms) || result.rooms.length === 0) {
    return '—';
  }
  return result.rooms
    .map((r) => [r.room_type, r.room_number ? `#${r.room_number}` : null].filter(Boolean).join(' '))
    .join(', ');
}

/** Canonical folio URL (normalized in bookingApi.lookupBookingByReference). */
function resolveFolioPdfUrl(row) {
  const url = row?.folio_pdf_url;
  if (typeof url === 'string' && url.trim()) {
    return url.trim();
  }
  return null;
}

function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function contactInputLooksLikePhone(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('+')) return true;
  return /\d/.test(trimmed);
}

export function BookingLookupPage() {
  const { t } = useApp();
  const location = useLocation();
  const reduced = useReducedMotion();
  const resultRef = useRef(null);
  const contactInputRef = useRef(null);
  const [searchParams] = useSearchParams();

  useDocumentMeta({
    title: t('lookup.title', 'Find My Booking'),
    description: t(
      'lookup.subtitle',
      'Look up reservation status with your booking reference and contact details — no sign-in required.'
    ),
    canonicalPath: `${ROUTES.bookingLookup}${location.search}`,
  });
  const queryRef = searchParams.get('ref') || searchParams.get('booking_code');

  const [bookingCode, setBookingCode] = useState('');
  const [contact, setContact] = useState('');
  const [loading, setLoading] = useState(false);
  /** @type {'not_found' | 'rate_limited' | 'server_error' | null} */
  const [lookupErrorKind, setLookupErrorKind] = useState(null);
  const [fieldsError, setFieldsError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!queryRef) return undefined;
    setBookingCode((prev) => (prev.trim() ? prev : queryRef));
    const focusTimer = window.setTimeout(() => {
      contactInputRef.current?.focus();
    }, 100);
    return () => window.clearTimeout(focusTimer);
  }, [queryRef]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldsError('');
    setLookupErrorKind(null);
    setResult(null);

    const code = bookingCode.trim();
    const contactValue = contact.trim();
    if (!code || !contactValue) {
      setFieldsError(t('lookup.fieldsRequired'));
      return;
    }

    setLoading(true);
    try {
      const data = await lookupBookingByReference({
        booking_code: code,
        contact: contactValue,
      });
      setResult(data);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 404) {
        setLookupErrorKind('not_found');
      } else if (status === 429) {
        setLookupErrorKind('rate_limited');
      } else if (!err?.response || status >= 500) {
        setLookupErrorKind('server_error');
      } else {
        setLookupErrorKind('not_found');
      }
    } finally {
      setLoading(false);
    }
  };

  const branchLabel = result?.branch
    ? [result.branch.name, result.branch.city || result.branch.province].filter(Boolean).join(' · ')
    : '—';

  const guestSummary =
    result && (result.adults > 0 || result.children > 0)
      ? [
          result.adults > 0 ? `${result.adults}` : null,
          result.children > 0 ? `${result.children}` : null,
        ]
          .filter(Boolean)
          .join(' / ')
      : null;

  const folioPdfUrl = useMemo(() => resolveFolioPdfUrl(result), [result]);

  useEffect(() => {
    if (!result) return undefined;
    const timer = window.setTimeout(() => {
      resultRef.current?.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'start',
      });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [result, reduced]);

  const handleViewOfficialReceipt = () => {
    const pdfUrl = folioPdfUrl;
    if (!pdfUrl || !isHttpUrl(pdfUrl)) return;
    window.open(pdfUrl, '_blank', 'noopener,noreferrer');
  };

  const handleOpenConcierge = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('solara:open-concierge'));
    }
  };

  const ContactFieldIcon = contactInputLooksLikePhone(contact) ? Phone : Mail;

  return (
    <div className="w-full min-h-dvh bg-bg text-text">
      <header className="relative overflow-hidden border-b border-border">
        <div
          className="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-[#1a1510]"
          aria-hidden
        />
        <div
          className="absolute inset-0 opacity-[0.2] bg-[radial-gradient(ellipse_at_bottom_left,_var(--tw-gradient-stops))] from-amber-400/35 via-transparent to-transparent"
          aria-hidden
        />
        <div
          className="relative max-w-4xl mx-auto px-4 pb-12 text-center transition-[padding] duration-200"
          style={{ paddingTop: 'calc(var(--site-header-height, 68px) + 20px)' }}
        >
          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0.2 : 0.5, ease: easeLuxury }}
            className="space-y-3"
          >
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-white leading-tight">
              {t('lookup.title')}
            </h1>
            <p className="text-sm text-white/75 leading-relaxed max-w-xl mx-auto">{t('lookup.subtitle')}</p>
          </motion.div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-7 bg-surface p-6 sm:p-8 rounded-[var(--radius-card)] border border-border shadow-xl">
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {fieldsError && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                  <span>{fieldsError}</span>
                </motion.div>
              )}

              {lookupErrorKind === 'not_found' && !result && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: easeLuxury }}
                  className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-1.5"
                >
                  <p className="font-serif text-sm font-semibold text-text">
                    {t('lookup.notFoundTitle')}
                  </p>
                  <p className="text-xs text-muted leading-relaxed">
                    {t(
                      'lookup.notFoundDesc',
                      'We could not find a reservation matching this code and contact details.',
                    )}
                  </p>
                </motion.div>
              )}

              {lookupErrorKind === 'rate_limited' && !result && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: easeLuxury }}
                  className="flex gap-2.5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-100"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                  <span>
                    {t(
                      'lookup.rateLimited',
                      'Too many lookup requests. Please wait a moment before trying again.',
                    )}
                  </span>
                </motion.div>
              )}

              {lookupErrorKind === 'server_error' && !result && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: easeLuxury }}
                  className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-3"
                >
                  <p className="text-xs text-text leading-relaxed">
                    {t(
                      'lookup.serverError',
                      'Unable to reach the reservation server. Please contact our 24/7 Concierge for immediate assistance.',
                    )}
                  </p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <a
                      href={`tel:${t('lookup.hotline').replace(/\s/g, '')}`}
                      className="inline-flex items-center gap-1.5 text-rose-900 dark:text-rose-100 hover:text-gold font-medium"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      {t('lookup.hotline')}
                    </a>
                    <button
                      type="button"
                      onClick={handleOpenConcierge}
                      className="inline-flex items-center gap-1.5 text-rose-900 dark:text-rose-100 hover:text-gold font-medium cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      {t('lookup.chatConcierge', 'Chat with Concierge')}
                    </button>
                  </div>
                </motion.div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="booking-ref" className="block text-xs font-medium text-text-secondary">
                  {t('lookup.refLabel')}
                  <span className="text-gold ml-0.5" aria-hidden>
                    *
                  </span>
                </label>
                <input
                  id="booking-ref"
                  name="booking_code"
                  type="text"
                  required
                  value={bookingCode}
                  onChange={(e) => setBookingCode(e.target.value)}
                  placeholder={t('lookup.refPlaceholder')}
                  autoComplete="off"
                  className={INPUT_CLASS_PLAIN}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="booking-contact" className="block text-xs font-medium text-text-secondary">
                  {t('lookup.contactLabel')}
                  <span className="text-gold ml-0.5" aria-hidden>
                    *
                  </span>
                </label>
                <div className="relative">
                  <ContactFieldIcon
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none"
                    aria-hidden
                  />
                  <input
                    ref={contactInputRef}
                    id="booking-contact"
                    name="contact"
                    type="text"
                    required
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder={t('lookup.contactPlaceholder')}
                    autoComplete="username"
                    className={INPUT_CLASS_ICON}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="pill-btn-km-safe w-full py-3.5 px-6 rounded-xl font-medium text-sm leading-normal text-stone-950 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-300 hover:to-amber-500 shadow-md hover:shadow-lg hover:shadow-amber-500/20 transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Spinner
                      iconOnly
                      iconClassName="w-4 h-4 text-stone-950"
                      label={t('lookup.searchingBtn')}
                    />
                    <span>{t('lookup.searchingBtn')}</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4 text-stone-950" aria-hidden />
                    <span>{t('lookup.submitBtn')}</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-muted leading-relaxed text-center">
                {t('lookup.preferAccount')}{' '}
                <Link to={ROUTES.login} className="text-gold hover:underline font-medium">
                  {t('lookup.signIn')}
                </Link>
              </p>
            </form>
          </div>

          <aside className="md:col-span-5 bg-surface/80 p-6 rounded-[var(--radius-card)] border border-border space-y-4">
            <h2 className="font-serif text-base text-text">{t('lookup.helpTitle')}</h2>
            <p className="text-xs text-muted leading-relaxed">{t('lookup.helpBody')}</p>
            <div className="pt-2 border-t border-border space-y-2 text-xs">
              <a
                href={`tel:${t('lookup.hotline').replace(/\s/g, '')}`}
                className="flex items-center gap-2 text-text-secondary hover:text-gold transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                <span>{t('lookup.hotline')}</span>
              </a>
              <a
                href={`mailto:${t('lookup.emailUs')}`}
                className="flex items-center gap-2 text-text-secondary hover:text-gold transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                <span>{t('lookup.emailUs')}</span>
              </a>
            </div>
          </aside>
        </div>

        {result && (
          <motion.section
            ref={resultRef}
            initial={{ opacity: 0, y: reduced ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0.15 : 0.45, ease: easeLuxury }}
            aria-live="polite"
            className="mt-10 p-6 sm:p-8 rounded-[var(--radius-card)] border border-border bg-surface shadow-xl space-y-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-muted">
                  {result.booking_code}
                </p>
                <h2 className="font-serif text-xl sm:text-2xl text-text">{branchLabel}</h2>
                {result.guest_name && (
                  <p className="text-xs text-muted">{result.guest_name}</p>
                )}
              </div>
              {(() => {
                const meta = lookupStatusMeta(result.status, t, result);
                return (
                  <span
                    className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium ${meta.badgeClass || meta.className}`}
                  >
                    {meta.label}
                  </span>
                );
              })()}
            </div>

            {lookupResultIsReconciling(result) && (
              <motion.div
                role="status"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-3"
              >
                <p className="text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
                  {lookupStatusMeta(result.status, t, result).description}
                </p>
                <div className="flex flex-wrap gap-3 text-xs">
                  <a
                    href={`tel:${t('lookup.hotline').replace(/\s/g, '')}`}
                    className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-200 hover:text-amber-600 dark:hover:text-amber-400 font-medium"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    {t('lookup.hotline')}
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('solara:open-concierge'));
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-200 hover:text-amber-600 dark:hover:text-amber-400 font-medium cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    {t('payment.chatConcierge')}
                  </button>
                </div>
              </motion.div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
              <div className="space-y-1">
                <dt className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-gold" aria-hidden />
                  {t('lookup.accommodation')}
                </dt>
                <dd className="text-text font-medium">{villaTitle(result)}</dd>
              </div>

              <div className="space-y-1">
                <dt className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-gold" aria-hidden />
                  {t('lookup.location')}
                </dt>
                <dd className="text-text">{result.branch?.name || '—'}</dd>
              </div>

              <div className="space-y-1">
                <dt className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-gold" aria-hidden />
                  {t('footer.checkIn')}
                </dt>
                <dd className="text-text">{result.check_in || '—'}</dd>
              </div>

              <div className="space-y-1">
                <dt className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-gold" aria-hidden />
                  {t('footer.checkOut')}
                </dt>
                <dd className="text-text">{result.check_out || '—'}</dd>
              </div>

              {guestSummary && (
                <div className="space-y-1">
                  <dt className="text-[11px] uppercase tracking-wider text-muted flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-gold" aria-hidden />
                    {t('lookup.guests')}
                  </dt>
                  <dd className="text-text">
                    {result.adults > 0 && (
                      <span>
                        {result.adults} {t('confirm.adults')}
                      </span>
                    )}
                    {result.children > 0 && (
                      <span className={result.adults > 0 ? ' ml-1' : ''}>
                        · {result.children} {t('confirm.children')}
                      </span>
                    )}
                  </dd>
                </div>
              )}

              {result.total_amount > 0 && (
                <div className="space-y-1">
                  <dt className="text-[11px] uppercase tracking-wider text-muted">
                    {t('lookup.totalAmount')}
                  </dt>
                  <dd className="text-lg font-semibold text-gold">
                    ${Number(result.total_amount).toFixed(2)}
                  </dd>
                </div>
              )}
            </dl>

            <div className="pt-4 border-t border-border space-y-4">
              {folioPdfUrl && isHttpUrl(folioPdfUrl) ? (
                <button
                  type="button"
                  onClick={handleViewOfficialReceipt}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium text-stone-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-sm transition-all"
                >
                  <FileText className="w-4 h-4" aria-hidden />
                  {t('lookup.viewReceipt')}
                </button>
              ) : (
                <>
                  <div
                    className="rounded-xl border border-border bg-surface/90 p-4 sm:p-5 space-y-2 text-left"
                    role="status"
                  >
                    <p className="font-serif text-sm font-medium text-text">{t('lookup.folioNotReadyTitle')}</p>
                    <p className="text-xs text-muted leading-relaxed">{t('lookup.folioNotReadyDesc')}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenConcierge}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium text-stone-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-sm transition-all"
                    >
                      <Mail className="w-4 h-4" aria-hidden />
                      {t('lookup.requestReceipt')}
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-text-secondary border border-border bg-surface/80 hover:border-gold/40 hover:text-gold transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden />
                      {t('lookup.printConfirmation')}
                    </button>
                  </div>
                </>
              )}
              <Link
                to={ROUTES.login}
                className="inline-block text-xs text-muted hover:text-gold underline-offset-2 hover:underline"
              >
                {t('lookup.signIn')}
              </Link>
            </div>
          </motion.section>
        )}
      </main>
    </div>
  );
}

export default BookingLookupPage;