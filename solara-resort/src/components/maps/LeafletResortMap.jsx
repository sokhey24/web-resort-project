import React, { useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, ExternalLink, Globe, Map as MapIcon, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';

const createGoldIcon = () =>
  new L.DivIcon({
    className: 'custom-gold-pin',
    html: `
    <div style="position: relative; display: flex; align-items: center; justify-content: center;">
      <div style="position: absolute; width: 36px; height: 36px; background: rgba(212, 175, 55, 0.35); border-radius: 50%; animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
      <div style="width: 28px; height: 28px; background: #d4af37; border: 2px solid #ffffff; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); box-shadow: 0 4px 12px rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center;">
        <div style="width: 8px; height: 8px; background: #0b0f14; border-radius: 50%;"></div>
      </div>
    </div>
  `,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36],
  });

const DEFAULT_CENTER = [11.5564, 104.9282];

function BoundsFitter({ bounds }) {
  const map = useMap();
  React.useEffect(() => {
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
    }
  }, [bounds, map]);
  return null;
}

function resolveGoogleMapsIntentUrl(entry, lat, lng) {
  const custom =
    entry?.googleMapsUrl ||
    entry?.google_maps_url ||
    entry?.raw?.google_maps_url ||
  '';
  if (custom && /^https?:\/\//i.test(custom)) {
    return custom;
  }
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    entry?.address || entry?.location || entry?.name || ''
  )}`;
}

function branchHasCoords(b) {
  const lat = Number(b?.latitude);
  const lng = Number(b?.longitude);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export default function LeafletResortMap({
  branch,
  branches,
  className = '',
  heightClass = 'h-[460px]',
  height,
}) {
  const { t } = useApp();
  const [layerMode, setLayerMode] = useState('satellite');

  const branchList = useMemo(() => {
    if (branches && Array.isArray(branches)) {
      return branches.filter(branchHasCoords);
    }
    if (branch && branchHasCoords(branch)) {
      return [branch];
    }
    return [];
  }, [branch, branches]);

  const bounds = useMemo(() => {
    if (branchList.length === 0) return null;
    const points = branchList.map((b) => [Number(b.latitude), Number(b.longitude)]);
    if (branchList.length === 1) {
      const [lat, lng] = points[0];
      return L.latLngBounds([lat - 0.02, lng - 0.02], [lat + 0.02, lng + 0.02]);
    }
    const next = L.latLngBounds(points);
    if (next.isValid()) return next;
    return null;
  }, [branchList]);

  const initialCenter =
    branchList.length === 1
      ? [Number(branchList[0].latitude), Number(branchList[0].longitude)]
      : DEFAULT_CENTER;
  const initialZoom = branchList.length === 1 ? 14 : 7;

  const toggleActive = 'bg-gold text-[#0b0f14] shadow-md';
  const toggleIdle = 'text-slate-300 hover:text-white';

  const labelStreet = t('branches.location.mapModeStreet', 'Street');
  const labelSatellite = t('branches.location.mapModeSatellite', 'Satellite');
  const labelNavigate = t('branches.location.mapNavigate', 'Navigate');
  const labelOpenMaps = t('branches.location.openGoogleMapsApp', 'Open in Google Maps App');
  const labelViewSanctuary = t('branches.location.viewSanctuary', 'View Sanctuary');
  const layerGroupLabel = t('branches.location.mapLayerSwitch', 'Map layer');
  const satelliteHint = t(
    'branches.location.mapSatelliteHint',
    'Satellite view shows real aerial imagery — coastlines, forests, waterways, and roads around your sanctuary.'
  );
  const coordsPendingTitle = t('branches.location.coordsPendingTitle', 'Coordinates Pending');
  const coordsPendingBody = t(
    'branches.location.mapCoordsPending',
    'Precise geographic coordinates for this sanctuary are currently being charted by our concierge team.'
  );

  const heightStyle = height ? { height } : undefined;

  const pendingEntry = branch && !branchHasCoords(branch) ? branch : null;
  const pendingMapsUrl = pendingEntry
    ? resolveGoogleMapsIntentUrl(pendingEntry, null, null)
    : null;

  if (branchList.length === 0) {
    return (
      <div
        className={`w-full rounded-3xl bg-surface border border-border/60 flex flex-col items-center justify-center text-text-secondary p-6 text-center space-y-4 ${heightClass} ${className}`}
        style={heightStyle}
      >
        <MapPin className="w-8 h-8 text-gold mb-2 opacity-60" aria-hidden />
        <h4 className="font-serif font-bold text-text">{coordsPendingTitle}</h4>
        <p className="text-xs text-muted mt-1 max-w-sm">{coordsPendingBody}</p>
        {pendingEntry?.address || pendingEntry?.location ? (
          <p className="text-xs text-text-secondary max-w-md">{pendingEntry.address || pendingEntry.location}</p>
        ) : null}
        {pendingMapsUrl ? (
          <a
            href={pendingMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold text-[#0b0f14] text-xs font-semibold shadow-lg hover:bg-gold-light transition-all"
          >
            <Navigation className="w-4 h-4" aria-hidden />
            <span>{labelOpenMaps}</span>
          </a>
        ) : null}
      </div>
    );
  }

  const single = branchList.length === 1 ? branchList[0] : null;
  const singleLat = single ? Number(single.latitude) : null;
  const singleLng = single ? Number(single.longitude) : null;
  const singleMapsUrl = single
    ? resolveGoogleMapsIntentUrl(single, singleLat, singleLng)
    : null;

  return (
    <div className="space-y-2">
      <div
        className={`relative w-full ${height ? '' : heightClass} rounded-3xl overflow-hidden border border-border/60 shadow-2xl z-0 ${className}`}
        style={heightStyle}
      >
        <MapContainer
          center={initialCenter}
          zoom={initialZoom}
          scrollWheelZoom={false}
          attributionControl={false}
          zoomControl={false}
          className="w-full h-full z-0"
          style={{ background: '#0b0f14', minHeight: height ? height : undefined }}
        >
          {bounds ? <BoundsFitter bounds={bounds} /> : null}

          {layerMode === 'street' ? (
            <TileLayer
              key="osm-street"
              attribution=""
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
          ) : (
            <>
              <TileLayer
                key="esri-imagery"
                attribution=""
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
              <TileLayer
                key="esri-places"
                attribution=""
                url="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
            </>
          )}

          {branchList.map((b) => {
            const lat = Number(b.latitude);
            const lng = Number(b.longitude);
            const directMapUrl = resolveGoogleMapsIntentUrl(b, lat, lng);
            const name = b.name || 'Solara Sanctuary';
            const subtitle = b.city || b.destination || b.address || b.location || 'Cambodia';

            return (
              <Marker key={b.id ?? b.slug ?? `${lat},${lng}`} position={[lat, lng]} icon={createGoldIcon()}>
                <Popup>
                  <div className="p-2 max-w-xs text-slate-900">
                    <h4 className="font-serif font-bold text-sm text-slate-900">{name}</h4>
                    <p className="text-xs text-slate-600 mt-1">{subtitle}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {b.detailPath ? (
                        <Link
                          to={b.detailPath}
                          className="text-xs font-semibold text-amber-700 hover:underline"
                        >
                          {labelViewSanctuary}
                        </Link>
                      ) : null}
                      <a
                        href={directMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
                      >
                        <span>{labelNavigate}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden />
                      </a>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        <div
          className="absolute top-4 right-4 z-[1000] flex items-center bg-black/75 backdrop-blur-md p-1 rounded-2xl border border-white/20 shadow-xl"
          role="group"
          aria-label={layerGroupLabel}
        >
          <button
            type="button"
            onClick={() => setLayerMode('street')}
            aria-pressed={layerMode === 'street'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
              layerMode === 'street' ? toggleActive : toggleIdle
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden />
            <span>{labelStreet}</span>
          </button>
          <button
            type="button"
            onClick={() => setLayerMode('satellite')}
            aria-pressed={layerMode === 'satellite'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
              layerMode === 'satellite' ? toggleActive : toggleIdle
            }`}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden />
            <span>{labelSatellite}</span>
          </button>
        </div>

        {single && singleMapsUrl ? (
          <div className="absolute bottom-6 right-6 z-[1000]">
            <a
              href={singleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gold text-[#0b0f14] font-medium text-xs shadow-2xl hover:bg-gold-light transition-all backdrop-blur-md border border-white/20"
            >
              <Navigation className="w-4 h-4" aria-hidden />
              <span>{labelOpenMaps}</span>
            </a>
          </div>
        ) : null}
      </div>

      {layerMode === 'satellite' && branchList.length === 1 ? (
        <p className="text-[11px] text-muted leading-relaxed px-1 flex items-start gap-2">
          <Globe className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" aria-hidden />
          <span>{satelliteHint}</span>
        </p>
      ) : null}
    </div>
  );
}
