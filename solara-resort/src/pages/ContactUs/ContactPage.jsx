import React, { useState, useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { HeroSection } from '../../components/ui/HeroSection.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Select } from '../../components/ui/Select.jsx';
import { MARKETING_IMAGES } from '../../constants/marketingImages.js';
import { Phone, Mail, Clock, Send, MapPin, ArrowUpRight, Navigation } from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { useBranches } from '../../hooks/useCatalog.js';
import { submitContactInquiry } from '../../services/api/contactApi.js';
import { getApiErrorMessage, getValidationFieldErrors } from '../../services/api/errors.js';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import { PageDataGate } from '../../components/common/PageDataGate.jsx';
import { getCmsMediaUrl, resolveContactDetails } from '../../util/marketingContent.js';
import { SITE_CONTACT } from '../../constants/siteContact.js';
import LeafletResortMap from '../../components/maps/LeafletResortMap.jsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { resolveActivityImage } from '../../util/media.js';
import { ROUTES } from '../../config/routes.js';

const VALID_SUBJECTS = ['general', 'wedding', 'corporate', 'press'];

export const ContactPage = () => {
  const location = useLocation();
  const navState = location.state && typeof location.state === 'object' ? location.state : {};

  const { addToast, t, localize, language } = useApp();
  const { grouped } = useWebsiteContent();
  const contact = useMemo(
    () => resolveContactDetails(grouped, { t, language, siteContact: SITE_CONTACT }),
    [grouped, t, language]
  );
  const heroImage =
    getCmsMediaUrl(grouped, 'contact', 'hero_image') || MARKETING_IMAGES.hero;

  useDocumentMeta({
    title: t('contact.pageTitle', 'Connect with Solara Resorts'),
    description: t(
      'contact.pageSubtitle',
      'Our worldwide reservation concierge and on-property butler teams are dedicated to curating your ideal Cambodian residency.'
    ),
    canonicalPath: `${ROUTES.contact}${location.search}`,
    ogImage: resolveActivityImage(heroImage) || undefined,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const { branches, loading: branchesLoading } = useBranches({ per_page: 50 });
  const [resort, setResort] = useState('');
  const [subject, setSubject] = useState('general');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const localizedBranches = useMemo(
    () => branches.map((b) => (localize ? localize(b) : b)),
    [branches, localize]
  );

  const selectedBranch = useMemo(
    () => localizedBranches.find((b) => b.name === resort) || null,
    [localizedBranches, resort]
  );

  const mapBranch = useMemo(() => {
    if (selectedBranch) return selectedBranch;
    return (
      localizedBranches.find((b) => {
        const lat = Number(b.latitude);
        const lng = Number(b.longitude);
        return Number.isFinite(lat) && Number.isFinite(lng);
      }) || localizedBranches[0] || null
    );
  }, [selectedBranch, localizedBranches]);

  const mapBranchHasCoords = useMemo(() => {
    if (!mapBranch) return false;
    const lat = Number(mapBranch.latitude);
    const lng = Number(mapBranch.longitude);
    return Number.isFinite(lat) && Number.isFinite(lng);
  }, [mapBranch]);

  const mapBranchGoogleUrl = useMemo(() => {
    if (!mapBranch) return null;
    const custom =
      mapBranch.googleMapsUrl ||
      mapBranch.google_maps_url ||
      mapBranch.raw?.google_maps_url ||
      '';
    if (custom && /^https?:\/\//i.test(custom)) return custom;
    if (mapBranchHasCoords) {
      return `https://www.google.com/maps/dir/?api=1&destination=${mapBranch.latitude},${mapBranch.longitude}`;
    }
    const query = mapBranch.address || mapBranch.location || mapBranch.name || '';
    return query
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
      : null;
  }, [mapBranch, mapBranchHasCoords]);

  useEffect(() => {
    if (navState.branchId && localizedBranches.length > 0) {
      const match = localizedBranches.find((b) => String(b.id) === String(navState.branchId));
      if (match?.name) {
        setResort(match.name);
      }
    } else if (navState.branchName) {
      setResort(navState.branchName);
    }
    if (navState.subject) {
      setSubject(VALID_SUBJECTS.includes(navState.subject) ? navState.subject : 'general');
    }
    if (navState.message) {
      setMessage((prev) => prev || navState.message);
    }
  }, [
    navState.branchId,
    navState.branchName,
    navState.subject,
    navState.message,
    localizedBranches,
  ]);

  useEffect(() => {
    if (branchesLoading || resort || navState.branchName || navState.branchId) return;
    if (localizedBranches.length > 0) {
      setResort(localizedBranches[0].name);
    }
  }, [
    branchesLoading,
    localizedBranches,
    resort,
    navState.branchName,
    navState.branchId,
  ]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setFormError('');
    setFieldErrors({});

    try {
      const branchId =
        selectedBranch?.id ??
        (navState.branchId ? Number(navState.branchId) : undefined);

      const result = await submitContactInquiry({
        guest_name: name.trim(),
        guest_email: email.trim(),
        guest_phone: phone.trim(),
        resort_name: resort,
        ...(branchId ? { branch_id: branchId } : {}),
        subject,
        message: message.trim(),
      });

      if (!result?.success) {
        setFormError(
          t('contact.submitFailed', 'Unable to send your message. Please try again.')
        );
        return;
      }

      addToast(t('contact.submitSuccess', 'Thank you. Your message has been received by our concierge team.'), 'success');
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch (err) {
      const apiErrors = getValidationFieldErrors(err);
      if (Object.keys(apiErrors).length > 0) {
        const mapped = {};
        Object.entries(apiErrors).forEach(([key, message]) => {
          if (key === 'guest_name') mapped.name = message;
          else if (key === 'guest_email') mapped.email = message;
          else if (key === 'guest_phone') mapped.phone = message;
          else if (key === 'resort_name') mapped.resort = message;
          else mapped[key] = message;
        });
        setFieldErrors(mapped);
      }
      setFormError(
        getApiErrorMessage(
          err,
          t('contact.submitFailed', 'Unable to send your message. Please try again.')
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageDataGate loading={branchesLoading} message={t('common.loadingContact', 'Connecting you with our concierge…')}>
    <div className="w-full pb-page-safe">
      <HeroSection
        image={heroImage}
        badge={language === 'km' ? 'ជំនួយការផ្ទាល់' : 'Direct Concierge'}
        title={t('contact.pageTitle', 'Connect with Solara Resorts')}
        subtitle={t('contact.pageSubtitle', 'Our worldwide reservation concierge and on-property butler teams are dedicated to curating your ideal Cambodian residency.')}
        heightClass="min-h-[440px]"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          <div className="space-y-8">
            <div className="space-y-3">
              <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                {t('contact.directChannels', 'Direct Channels')}
              </span>
              <h2 className="text-2xl font-serif font-bold text-text">
                {language === 'km' ? 'ក្រុមជំនួយការកណ្តាល' : 'Central Concierge Guild'}
              </h2>
              <p className="text-xs text-muted leading-relaxed font-light">
                {language === 'km'
                  ? 'បម្រើសេវាកម្ម ២៤ ម៉ោងជារៀងរាល់ថ្ងៃ សម្រាប់ការកក់បន្ទប់ ការដឹកជញ្ជូន ឬការរៀបចំកញ្ចប់វិស្សមកាលពិសេស។'
                  : 'Available 24 hours daily for reservation assistance, private helicopter connections, or custom retreat planning.'}
              </p>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-[var(--radius-card)] bg-surface border border-border flex items-start gap-3.5">
                <Phone className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div className="space-y-0.5 text-xs">
                  <span className="font-semibold text-text block">{contact.phoneLabel}</span>
                  <a href={contact.phoneHref} className="text-muted hover:text-gold block">
                    {contact.phonePrimary}
                  </a>
                  {contact.phoneSecondary && (
                    <span className="text-muted block">{contact.phoneSecondary}</span>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-[var(--radius-card)] bg-surface border border-border flex items-start gap-3.5">
                <Mail className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div className="space-y-0.5 text-xs">
                  <span className="font-semibold text-text block">{contact.emailLabel}</span>
                  <a href={contact.emailHref} className="text-muted hover:text-gold block">
                    {contact.emailPrimary}
                  </a>
                  {contact.emailSecondary && (
                    <span className="text-muted block">{contact.emailSecondary}</span>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-[var(--radius-card)] bg-surface border border-border flex items-start gap-3.5">
                <Clock className="w-4 h-4 text-gold shrink-0 mt-1" />
                <div className="space-y-0.5 text-xs">
                  <span className="font-semibold text-text block">{contact.hoursLabel}</span>
                  <span className="text-muted">{contact.hoursValue}</span>
                </div>
              </div>

              {contact.address && (
                <div className="p-4 rounded-[var(--radius-card)] bg-surface border border-border flex items-start gap-3.5">
                  <div className="p-2 rounded-xl bg-gold/10 text-gold shrink-0">
                    <MapPin className="w-4 h-4" aria-hidden />
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wider text-muted font-semibold">
                      {t('contact.hqAddress', 'Sanctuary Headquarters')}
                    </div>
                    <p className="text-xs font-medium text-text mt-1 leading-relaxed">
                      {contact.address}
                    </p>
                  </div>
                </div>
              )}

              {(contact.facebookUrl || contact.telegramUrl || contact.instagramUrl) && (
                <div className="p-4 rounded-[var(--radius-card)] bg-surface border border-border text-xs space-y-2">
                  <span className="font-semibold text-text block">
                    {t('contact.social', 'Social & messaging')}
                  </span>
                  <div className="flex flex-wrap gap-3">
                    {contact.facebookUrl && (
                      <a href={contact.facebookUrl} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
                        Facebook
                      </a>
                    )}
                    {contact.telegramUrl && (
                      <a href={contact.telegramUrl} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
                        Telegram
                      </a>
                    )}
                    {contact.instagramUrl && (
                      <a href={contact.instagramUrl} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
                        Instagram
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-6 border-t border-border space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
                {t('contact.sanctuaryProperties', 'Sanctuary Properties')}
              </h4>
              {branchesLoading ? (
                <p className="text-xs text-muted animate-pulse">
                  {t('common.loading', 'Loading...')}
                </p>
              ) : (
                <div className="space-y-2 text-xs text-muted">
                  {localizedBranches.map((branch) => (
                    <div key={branch.id} className="pb-2 border-b border-border/40">
                      <Link
                        to={branch.detailPath || `/facilities/${branch.id}`}
                        className="font-serif font-semibold text-text hover:text-gold transition-colors flex items-center justify-between group"
                      >
                        <span>{branch.name}</span>
                        <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-gold" />
                      </Link>
                      <p className="text-[11px] text-muted mt-0.5">{branch.location}</p>
                      {branch.contactPhone && (
                        <p className="text-[11px] text-gold">{branch.contactPhone}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-surface border border-border p-8 rounded-[var(--radius-card)] shadow-lg space-y-6">
            <div className="space-y-2">
              <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                {t('contact.sendInquiry', 'Send an Inquiry')}
              </span>
              <h3 className="text-2xl font-serif font-bold text-text">
                {language === 'km' ? 'ផ្ញើសំណើ ឬសំណួរមកកាន់យើង' : 'Direct Resident Inquiry Form'}
              </h3>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {formError && (
                <p className="text-xs text-error" role="alert">
                  {formError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={t('contact.fullName', 'Full Name')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Sokhy Vann"
                  required
                />
                <Input
                  label={t('contact.email', 'Email Address')}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="sokhyvann29@gmail.com"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label={t('contact.phone', 'Telephone / WhatsApp')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+855 12 345 678"
                  required
                />
                <Select
                  label={t('contact.sanctuaryInterest', 'Sanctuary of Interest')}
                  value={resort}
                  onChange={(e) => setResort(e.target.value)}
                  disabled={branchesLoading}
                >
                  {branchesLoading ? (
                    <option value="">{t('common.loading', 'Loading...')}</option>
                  ) : (
                    localizedBranches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))
                  )}
                </Select>
              </div>

              <Select
                label={t('contact.inquiryNature', 'Inquiry Nature')}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                <option value="general">{t('contact.generalInquiry', 'General Inquiry & Reservations')}</option>
                <option value="wedding">{t('contact.privateEvent', 'Weddings & Celebrations')}</option>
                <option value="corporate">{t('contact.corporateRetreat', 'Corporate Retreats')}</option>
                <option value="press">{t('contact.pressMedia', 'Press & Media Relations')}</option>
              </Select>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-text">
                  {t('contact.message', 'Your Message or Special Inquiries')}
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  required
                  placeholder={language === 'km' ? 'សូមសរសេរសំណួរ ឬសំណើពិសេសរបស់អ្នកនៅទីនេះ...' : 'Please specify dates, party size, dietary requirements, or private villa preferences...'}
                  className="w-full rounded-[var(--radius-input)] bg-bg border border-border px-3.5 py-2.5 text-xs text-text placeholder:text-muted focus:outline-none focus:border-gold"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  variant="gold"
                  size="md"
                  isLoading={isSubmitting}
                  disabled={branchesLoading}
                  leftIcon={<Send className="w-4 h-4" />}
                >
                  {t('contact.submitInquiry', 'Submit Guest Inquiry')}
                </Button>
              </div>
            </form>
          </div>
        </div>

        {mapBranch ? (
          <section className="mt-16 space-y-4" aria-labelledby="contact-map-heading">
            <div>
              <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                {t('contact.propertyMapEyebrow', 'Sanctuary Location')}
              </span>
              <h3 id="contact-map-heading" className="text-2xl font-serif font-bold text-text mt-1">
                {mapBranch.name}
              </h3>
              <p className="text-xs text-muted mt-2">{mapBranch.location || mapBranch.address}</p>
            </div>
            {mapBranchHasCoords ? (
              <LeafletResortMap branch={mapBranch} heightClass="h-[400px] sm:h-[460px]" />
            ) : (
              <div className="w-full h-[320px] sm:h-[400px] rounded-[var(--radius-card)] bg-surface border border-border/60 p-8 flex flex-col items-center justify-center text-center space-y-4">
                <MapPin className="w-10 h-10 text-gold opacity-70" aria-hidden />
                <p className="text-sm text-text-secondary max-w-md">
                  {mapBranch.address || mapBranch.location || t('contact.mapCoordsPending', 'Map coordinates are being verified for this sanctuary.')}
                </p>
                {mapBranchGoogleUrl ? (
                  <a
                    href={mapBranchGoogleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold text-[#0b0f14] text-xs font-semibold shadow-lg hover:bg-gold-light transition-all"
                  >
                    <Navigation className="w-4 h-4" aria-hidden />
                    {t('branches.location.openGoogleMapsApp', 'Open in Google Maps App')}
                  </a>
                ) : null}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
    </PageDataGate>
  );
};
