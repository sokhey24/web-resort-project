import React, { useState, useMemo, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Alert } from 'antd';
import { normalizeLatLngPair, validateLatitude, validateLongitude } from '../../util/geoCoordinates';
import { CheckCircleFilled, ExclamationCircleFilled } from '@ant-design/icons';

/** Default map center when no coords are set (Phnom Penh). */
const DEFAULT_CENTER = [11.5564, 104.9282];

const adminIcon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

function coordsToPosition(latitude, longitude) {
  const { latitude: lat, longitude: lng } = normalizeLatLngPair(latitude, longitude);
  if (lat == null || lng == null) return null;
  return [lat, lng];
}

function MapViewSync({ center, flyOnChange }) {
  const map = useMap();
  useEffect(() => {
    if (flyOnChange) {
      map.flyTo(center, Math.max(map.getZoom(), 14), { duration: 0.6 });
    } else {
      map.setView(center, map.getZoom());
    }
  }, [center, flyOnChange, map]);
  return null;
}

function emitCoords(lat, lng, setPosition, onChange) {
  const next = coordsToPosition(lat, lng);
  if (!next) return;
  setPosition(next);
  onChange?.({ latitude: next[0], longitude: next[1] });
}

function LocationMarker({ position, setPosition, onChange }) {
  useMapEvents({
    click(e) {
      emitCoords(e.latlng.lat, e.latlng.lng, setPosition, onChange);
    },
  });

  const eventHandlers = useMemo(
    () => ({
      dragend(e) {
        const marker = e.target;
        if (marker != null) {
          const latLng = marker.getLatLng();
          emitCoords(latLng.lat, latLng.lng, setPosition, onChange);
        }
      },
    }),
    [onChange, setPosition]
  );

  return (
    <Marker draggable eventHandlers={eventHandlers} position={position} icon={adminIcon} />
  );
}

export default function AdminLeafletPicker({ value = {}, onChange }) {
  const initialLat = Number(value.latitude);
  const initialLng = Number(value.longitude);
  const hasInitial = Number.isFinite(initialLat) && Number.isFinite(initialLng);

  const [position, setPosition] = useState(() =>
    hasInitial ? coordsToPosition(initialLat, initialLng) ?? DEFAULT_CENTER : DEFAULT_CENTER
  );
  const [layerMode, setLayerMode] = useState('street');
  const [flyOnChange, setFlyOnChange] = useState(false);

  useEffect(() => {
    const next = coordsToPosition(value.latitude, value.longitude);
    if (!next) return;
    setPosition((prev) => {
      if (Math.abs(next[0] - prev[0]) > 1e-7 || Math.abs(next[1] - prev[1]) > 1e-7) {
        setFlyOnChange(true);
        return next;
      }
      return prev;
    });
  }, [value.latitude, value.longitude]);

  useEffect(() => {
    if (!flyOnChange) return;
    const t = window.setTimeout(() => setFlyOnChange(false), 700);
    return () => window.clearTimeout(t);
  }, [flyOnChange, position]);

  const coordReadout =
    Number.isFinite(position[0]) && Number.isFinite(position[1])
      ? `${position[0].toFixed(6)}, ${position[1].toFixed(6)}`
      : '—';

  const latCheck = validateLatitude(value.latitude ?? position[0]);
  const lngCheck = validateLongitude(value.longitude ?? position[1]);
  const gpsVerified =
    latCheck.ok && lngCheck.ok && latCheck.value != null && lngCheck.value != null;

  return (
    <div className="space-y-3">
      <Alert
        message="Interactive GPS Picker"
        description="Worldwide map — pan and zoom anywhere. Paste a Google Maps link from any country to jump the pin, or click/drag on Street or Satellite (Esri)."
        type="info"
        showIcon
        className="mb-2"
      />
      <div className="relative w-full h-[350px] rounded-xl overflow-hidden border border-gray-200 z-0">
        <MapContainer
          center={position}
          zoom={hasInitial ? 13 : 3}
          attributionControl={false}
          scrollWheelZoom
          worldCopyJump
          className="w-full h-full z-0"
          minZoom={2}
          maxZoom={19}
        >
          {layerMode === 'street' ? (
            <TileLayer
              attribution=""
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              noWrap={false}
            />
          ) : (
            <>
              <TileLayer
                attribution=""
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
              <TileLayer
                attribution=""
                url="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
            </>
          )}
          <MapViewSync center={position} flyOnChange={flyOnChange} />
          <LocationMarker position={position} setPosition={setPosition} onChange={onChange} />
        </MapContainer>

        <div className="absolute top-3 right-3 z-[1000] flex items-center bg-white/95 backdrop-blur-sm p-0.5 rounded-lg border border-gray-200 shadow-md text-xs font-medium">
          <button
            type="button"
            onClick={() => setLayerMode('street')}
            className={`px-2.5 py-1.5 rounded-md transition-colors ${
              layerMode === 'street'
                ? 'bg-[#FF6B00] text-white'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Street (OSM)
          </button>
          <button
            type="button"
            onClick={() => setLayerMode('satellite')}
            className={`px-2.5 py-1.5 rounded-md transition-colors ${
              layerMode === 'satellite'
                ? 'bg-[#FF6B00] text-white'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Satellite (Esri)
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500 font-mono tabular-nums">
          Current GPS: <span className="text-gray-700">{coordReadout}</span>
        </p>
        {gpsVerified ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-green-700 bg-green-50 border border-green-200 px-2.5 py-1 rounded-full">
            <CheckCircleFilled className="text-green-600" />
            GPS verified — pin ready for guest map
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
            <ExclamationCircleFilled className="text-amber-600" />
            Set coordinates before save
          </span>
        )}
      </div>
    </div>
  );
}
