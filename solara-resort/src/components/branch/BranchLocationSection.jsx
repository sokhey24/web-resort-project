import React, { useMemo } from 'react';
import {
  MapPin,
  Compass,
  Navigation,
  Plane,
  Car,
  Ship,
  CloudSun,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { getBranchLocationGuide } from './branchLocationGuide.js';
import LeafletResortMap from '../maps/LeafletResortMap.jsx';

function GuideCard({ icon: Icon, title, children }) {
  return (
    <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4 flex gap-3">
      <div
        className="w-10 h-10 rounded-[var(--radius-button)] bg-gold/10 border border-gold/25 flex items-center justify-center shrink-0"
        aria-hidden
      >
        <Icon className="w-5 h-5 text-gold" strokeWidth={1.75} />
      </div>
      <div className="min-w-0">
        <h4 className="text-sm font-semibold text-text font-serif leading-snug">{title}</h4>
        <div className="text-xs text-text-secondary leading-relaxed mt-1">{children}</div>
      </div>
    </article>
  );
}

export function BranchLocationSection({ branch, branchName }) {
  const { t, language } = useApp();

  const guide = useMemo(() => getBranchLocationGuide(branch), [branch]);

  const lat = Number(branch?.latitude);
  const lng = Number(branch?.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const customMapsUrl =
    branch?.googleMapsUrl ||
    branch?.google_maps_url ||
    branch?.raw?.google_maps_url ||
    '';

  const mapsLink =
    customMapsUrl && /^https?:\/\//i.test(customMapsUrl)
      ? customMapsUrl
      : hasCoords
        ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            branch?.address || branch?.location || branchName || ''
          )}`;

  const cmsArrivalText =
    language === 'km'
      ? branch?.arrivalGuideKm || branch?.raw?.arrival_guide_km
      : branch?.arrivalGuide || branch?.raw?.arrival_guide;

  const weatherLabel = t(guide.weatherKey, guide.weatherFallback);

  return (
    <section
      id="branch-location"
      className="scroll-mt-36 space-y-6"
      aria-labelledby="branch-location-heading"
    >
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
            {t('resorts.locationEyebrow', 'Arrival & Orientation')}
          </span>
          <h3 id="branch-location-heading" className="text-2xl font-serif font-bold text-text mt-1">
            {t('branches.location.mapAndGuideTitle', 'Interactive Map & Arrival Guide')}
          </h3>
          <p className="text-xs text-muted mt-2 max-w-xl">
            {t(
              'branches.location.mapAndGuideSubtitle',
              'Navigate your sanctuary with curated transfers, climate context, and landmark distances.'
            )}
          </p>
        </div>
        <div
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface border border-gold/30 text-sm text-text shadow-sm"
          role="status"
        >
          <CloudSun className="w-4 h-4 text-gold shrink-0" aria-hidden />
          <span className="font-medium">{weatherLabel}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch">
        <div className="relative flex flex-col">
          {hasCoords ? (
            <LeafletResortMap
              branch={branch}
              height="420px"
              className="!rounded-[var(--radius-card)]"
            />
          ) : (
            <div className="w-full min-h-[280px] sm:min-h-[360px] flex-1 rounded-[var(--radius-card)] bg-surface border border-border/60 p-8 text-center flex flex-col items-center justify-center space-y-4">
              <MapPin className="w-10 h-10 text-gold mx-auto opacity-70" aria-hidden />
              <h4 className="font-serif font-bold text-xl text-text">
                {branchName || branch?.name || 'Sanctuary Location'}
              </h4>
              <p className="text-sm text-text-secondary max-w-md">
                {branch?.address || branch?.location || 'Cambodia'}
              </p>
              {mapsLink ? (
                <a
                  href={mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gold text-[#0b0f14] text-xs font-semibold shadow-lg hover:bg-gold-light transition-all"
                >
                  <Navigation className="w-4 h-4" aria-hidden />
                  {t('branches.location.openGoogleMapsApp', 'Open in Google Maps App')}
                </a>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <header className="pb-1 border-b border-border/80">
            <h4 className="text-lg font-serif font-bold text-text flex items-center gap-2">
              <MapPin className="w-5 h-5 text-gold shrink-0" aria-hidden />
              {t('branches.location.arrivalGuideTitle', 'Arrival & Sanctuary Access Guide')}
            </h4>
            {hasCoords && (
              <p className="text-[11px] text-muted font-mono mt-2">
                {t('resorts.gpsCoordinates', 'GPS coordinates')}: {lat.toFixed(5)}, {lng.toFixed(5)}
              </p>
            )}
          </header>

          {cmsArrivalText ? (
            <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
              <h4 className="text-sm font-semibold text-text font-serif leading-snug mb-2">
                {t('branches.location.arrivalLogisticsTitle', 'Arrival & transfer logistics')}
              </h4>
              <p className="text-xs text-text-secondary leading-relaxed whitespace-pre-line">
                {cmsArrivalText}
              </p>
            </article>
          ) : null}

          <GuideCard
            icon={Car}
            title={t('branches.location.vipChauffeurTitle', 'Private VIP Chauffeur')}
          >
            <ul className="space-y-2 list-none">
              <li className="flex gap-2">
                <Plane className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" aria-hidden />
                <span>{t(guide.chauffeurPhnomPenhKey, guide.chauffeurPhnomPenhFallback)}</span>
              </li>
              <li className="flex gap-2">
                <Car className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" aria-hidden />
                <span>{t(guide.chauffeurSihanoukvilleKey, guide.chauffeurSihanoukvilleFallback)}</span>
              </li>
            </ul>
          </GuideCard>

          {guide.coastal && guide.speedboatKey && (
            <GuideCard
              icon={Ship}
              title={t('branches.location.speedboatTitle', 'Speedboat & Yacht Transfer')}
            >
              {t(guide.speedboatKey, guide.speedboatFallback)}
            </GuideCard>
          )}

          {guide.helicopter && (
            <GuideCard
              icon={Plane}
              title={t('branches.location.helicopterTitle', 'Helicopter Pad')}
            >
              {t(
                'branches.location.helicopterDesc',
                'Private helicopter landing coordination available with 24-hour advance notice.'
              )}
            </GuideCard>
          )}

          <div className="rounded-[var(--radius-card)] border border-border bg-bg-secondary/60 p-4">
            <h4 className="text-xs uppercase tracking-[0.18em] text-gold font-semibold mb-3 flex items-center gap-2">
              <Compass className="w-4 h-4" aria-hidden />
              {t('branches.location.landmarksTitle', 'Key Landmark Distances')}
            </h4>
            <ul className="space-y-2">
              {guide.landmarks.map((item) => (
                <li
                  key={item.key}
                  className="flex items-start gap-2 text-xs text-text font-medium leading-relaxed"
                >
                  <MapPin className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" aria-hidden />
                  <span>{t(item.key, item.fallback)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export default BranchLocationSection;
