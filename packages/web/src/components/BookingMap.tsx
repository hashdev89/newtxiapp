'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import Map, { Layer, Marker, NavigationControl, Source } from 'react-map-gl';
import type { ExpressionSpecification } from 'mapbox-gl';
import type { MapRef } from 'react-map-gl';
import type { Map as MapboxMap, MapMouseEvent } from 'mapbox-gl';
import { SRI_LANKA_DEFAULT_VIEW, type Location } from '@taxi/shared';
import 'mapbox-gl/dist/mapbox-gl.css';

type PinMode = 'pickup' | 'dropoff';

type Props = {
  mapboxToken: string;
  pickup: Location | null;
  dropoff: Location | null;
  routeCoordinates: [number, number][] | null;
  pinMode?: PinMode | null;
  onMapPin?: (lng: number, lat: number) => void;
  pinResolving?: boolean;
  /** Optional GPS dot (separate from pickup/dropoff pins). */
  userGps?: { latitude: number; longitude: number } | null;
};

/** Your Mapbox Studio style (3D). Override with `NEXT_PUBLIC_MAPBOX_STYLE_URL` in `.env`. */
const MAP_STYLE_URL =
  process.env.NEXT_PUBLIC_MAPBOX_STYLE_URL ||
  'mapbox://styles/hashdev89/cmmzqmkp5003801r5d8xs1g35';

/**
 * Zoom “%” relative to Mapbox’s practical max zoom (~22):
 * - ~60% = normal map (no pickup/dropoff yet)
 * - ~70% = after pickup and/or dropoff is set (closer street-level view)
 */
const MAPBOX_ZOOM_MAX = 22;
const ZOOM_MAP_NORMAL = MAPBOX_ZOOM_MAX * 0.6;
const ZOOM_WITH_LOCATION = MAPBOX_ZOOM_MAX * 0.7;

/** Idle map: Sri Lanka center, ~60% zoom */
const defaultViewState = {
  longitude: SRI_LANKA_DEFAULT_VIEW.longitude,
  latitude: SRI_LANKA_DEFAULT_VIEW.latitude,
  zoom: ZOOM_MAP_NORMAL,
  pitch: 52,
  bearing: 0,
} as const;

const hintStyle: CSSProperties = {
  position: 'absolute',
  bottom: 14,
  left: 14,
  right: 14,
  textAlign: 'center',
  pointerEvents: 'none',
  zIndex: 2,
};

const hintPill: CSSProperties = {
  display: 'inline-block',
  background: 'rgba(10,10,11,0.82)',
  color: '#fafafa',
  padding: '10px 16px',
  borderRadius: 12,
  fontSize: 13,
  fontWeight: 600,
  border: '1px solid rgba(255,255,255,0.12)',
  backdropFilter: 'blur(8px)',
};

/** Mapbox Traffic v1 — real-time congestion (~8 min refresh) + road closures. */
const TRAFFIC_TILESET = 'mapbox://mapbox.mapbox-traffic-v1';

/** Closed roads = darker; severe congestion = bright red (Mapbox `closed` + `congestion` fields). */
const TRAFFIC_LINE_COLOR: ExpressionSpecification = [
  'case',
  ['==', ['get', 'closed'], 'yes'],
  '#7f1d1d',
  [
    'match',
    ['get', 'congestion'],
    'low',
    '#22c55e',
    'moderate',
    '#eab308',
    'heavy',
    '#f97316',
    'severe',
    '#dc2626',
    '#64748b',
  ],
];

const TRAFFIC_STORAGE_KEY = 'taxi-booking-show-traffic';

export default function BookingMap({
  mapboxToken,
  pickup,
  dropoff,
  routeCoordinates,
  pinMode = null,
  onMapPin,
  pinResolving = false,
  userGps = null,
}: Props) {
  const mapRef = useRef<MapRef>(null);
  /** After user sets/clears pickup or dropoff, allow flying back to ~60% “idle” zoom when both are cleared */
  const hasInteractedWithLocations = useRef(false);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [showTraffic, setShowTraffic] = useState(() => {
    try {
      const v = localStorage.getItem(TRAFFIC_STORAGE_KEY);
      return v !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(TRAFFIC_STORAGE_KEY, showTraffic ? 'true' : 'false');
    } catch {
      /* ignore */
    }
  }, [showTraffic]);
  const pinModeRef = useRef(pinMode);
  const pinResolvingRef = useRef(pinResolving);
  const onMapPinRef = useRef(onMapPin);
  const clickCleanupRef = useRef<(() => void) | null>(null);

  pinModeRef.current = pinMode;
  pinResolvingRef.current = pinResolving;
  onMapPinRef.current = onMapPin;

  const attachNativeClick = useCallback((map: MapboxMap) => {
    if (clickCleanupRef.current) {
      clickCleanupRef.current();
      clickCleanupRef.current = null;
    }
    const handler = (e: MapMouseEvent) => {
      if (pinResolvingRef.current) return;
      const mode = pinModeRef.current;
      const fn = onMapPinRef.current;
      if (!mode || !fn) return;
      fn(e.lngLat.lng, e.lngLat.lat);
    };
    map.on('click', handler);
    clickCleanupRef.current = () => {
      map.off('click', handler);
      clickCleanupRef.current = null;
    };
  }, []);

  const handleMapLoad = useCallback(
    (e: { target: MapboxMap }) => {
      setMapLoadError(null);
      attachNativeClick(e.target);
    },
    [attachNativeClick]
  );

  const handleMapError = useCallback((e: { error: Error }) => {
    const msg =
      e.error?.message ??
      'Map failed to load. Use a public (pk.) token in NEXT_PUBLIC_MAPBOX_TOKEN and check your style URL.';
    setMapLoadError(msg);
    console.error('[BookingMap]', e.error);
  }, []);

  useEffect(() => {
    return () => {
      clickCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Only pickup set — zoom to ~70% around pickup
    if (pickup && !dropoff) {
      hasInteractedWithLocations.current = true;
      map.flyTo({
        center: [pickup.longitude, pickup.latitude],
        zoom: ZOOM_WITH_LOCATION,
        pitch: 60,
        bearing: 0,
        duration: 700,
      });
      return;
    }

    // Only dropoff set — ~70% around dropoff
    if (!pickup && dropoff) {
      hasInteractedWithLocations.current = true;
      map.flyTo({
        center: [dropoff.longitude, dropoff.latitude],
        zoom: ZOOM_WITH_LOCATION,
        pitch: 60,
        bearing: 0,
        duration: 700,
      });
      return;
    }

    // Both cleared — return to ~60% island overview (after user had set at least one pin once)
    if (!pickup && !dropoff) {
      if (hasInteractedWithLocations.current) {
        map.flyTo({
          center: [defaultViewState.longitude, defaultViewState.latitude],
          zoom: ZOOM_MAP_NORMAL,
          pitch: 52,
          bearing: 0,
          duration: 600,
        });
      }
      return;
    }

    // Both pickup and dropoff — frame route (may zoom out if far apart)
    if (!pickup || !dropoff) return;
    hasInteractedWithLocations.current = true;
    const pad = 72;
    const p = pickup;
    const d = dropoff;
    map.fitBounds(
      [
        [Math.min(p.longitude, d.longitude), Math.min(p.latitude, d.latitude)],
        [Math.max(p.longitude, d.longitude), Math.max(p.latitude, d.latitude)],
      ],
      {
        padding: { top: pad, bottom: pad, left: pad, right: pad },
        duration: 650,
        pitch: 52,
        bearing: 0,
        maxZoom: Math.max(ZOOM_WITH_LOCATION, 16),
        minZoom: 4,
      }
    );
  }, [pickup, dropoff]);

  const lineData =
    routeCoordinates && routeCoordinates.length > 1
      ? ({
          type: 'Feature' as const,
          properties: {},
          geometry: {
            type: 'LineString' as const,
            coordinates: routeCoordinates,
          },
        })
      : null;

  const initial =
    pickup != null
      ? {
          longitude: pickup.longitude,
          latitude: pickup.latitude,
          zoom: ZOOM_WITH_LOCATION,
          pitch: 60,
          bearing: 0,
        }
      : dropoff != null
        ? {
            longitude: dropoff.longitude,
            latitude: dropoff.latitude,
            zoom: ZOOM_WITH_LOCATION,
            pitch: 60,
            bearing: 0,
          }
        : defaultViewState;

  const canPin = Boolean(pinMode && onMapPin && !pinResolving);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        borderRadius: 16,
        overflow: 'hidden',
      }}
    >
      <Map
        ref={mapRef}
        mapboxAccessToken={mapboxToken}
        initialViewState={initial}
        maxPitch={85}
        style={{ width: '100%', height: '100%' }}
        mapStyle={MAP_STYLE_URL}
        onLoad={handleMapLoad}
        onError={handleMapError}
        cursor={canPin ? 'crosshair' : 'grab'}
      >
        <NavigationControl position="top-right" showCompass visualizePitch={true} />

        {showTraffic && (
          <Source id="taxi-mapbox-traffic" type="vector" url={TRAFFIC_TILESET}>
            <Layer
              id="taxi-traffic-layer"
              type="line"
              source-layer="traffic"
              layout={{
                'line-join': 'round',
                'line-cap': 'round',
              }}
              paint={{
                'line-color': TRAFFIC_LINE_COLOR,
                'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 11, 1.8, 14, 3, 18, 5],
                'line-opacity': 0.92,
              }}
              minzoom={6}
            />
          </Source>
        )}

        {userGps && (
          <Marker longitude={userGps.longitude} latitude={userGps.latitude} anchor="center">
            <div
              title="Your location"
              style={{
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: '#3b82f6',
                border: '3px solid #fff',
                boxShadow: '0 0 0 2px rgba(59,130,246,0.5)',
              }}
            />
          </Marker>
        )}

        {pickup && (
          <Marker longitude={pickup.longitude} latitude={pickup.latitude} anchor="bottom">
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: '#22c55e',
                border: '3px solid #fff',
                boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
                pointerEvents: 'none',
              }}
            />
          </Marker>
        )}

        {dropoff && (
          <Marker longitude={dropoff.longitude} latitude={dropoff.latitude} anchor="bottom">
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: '#ef4444',
                border: '3px solid #fff',
                boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
                pointerEvents: 'none',
              }}
            />
          </Marker>
        )}

        {lineData && (
          <Source id="route-line" type="geojson" data={lineData}>
            <Layer
              id="route-line-layer"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': '#f59e0b',
                'line-width': 5,
                'line-opacity': 0.92,
              }}
            />
          </Source>
        )}
      </Map>

      {/* Traffic + legend: real-time congestion from Mapbox Traffic; road closures from Mapbox; coverage varies by region */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 56,
          zIndex: 4,
          maxWidth: 220,
          pointerEvents: 'auto',
        }}
      >
        <div
          style={{
            background: 'rgba(10,10,11,0.88)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            padding: '10px 12px',
            backdropFilter: 'blur(8px)',
            fontSize: 11,
            color: '#e4e4e7',
          }}
        >
          <span style={{ fontWeight: 700, display: 'block', marginBottom: 8 }}>Live traffic</span>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              marginBottom: 0,
              fontWeight: 600,
            }}
          >
            <input
              type="checkbox"
              checked={showTraffic}
              onChange={(e) => setShowTraffic(e.target.checked)}
            />
            Show congestion & closures
          </label>
          {showTraffic ? (
            <div style={{ marginTop: 10, lineHeight: 1.45, opacity: 0.95 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span style={{ width: 18, height: 3, background: '#22c55e', borderRadius: 1 }} /> Low
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span style={{ width: 18, height: 3, background: '#eab308', borderRadius: 1 }} /> Moderate
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span style={{ width: 18, height: 3, background: '#f97316', borderRadius: 1 }} /> Heavy
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span style={{ width: 18, height: 3, background: '#dc2626', borderRadius: 1 }} /> Severe
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <span style={{ width: 18, height: 3, background: '#7f1d1d', borderRadius: 1 }} /> Road closed
              </div>
              <div style={{ fontSize: 10, opacity: 0.75, lineHeight: 1.35 }}>
                Mapbox updates traffic about every 8 minutes. Severe slowdowns and official closures appear; this is not
                crowdsourced “reports” like Waze. Coverage is strongest on major roads.
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {pinMode && onMapPin && (
        <div style={hintStyle}>
          <span style={hintPill}>
            {pinResolving
              ? 'Finding address…'
              : `Click map to set ${pinMode === 'pickup' ? 'pickup' : 'dropoff'}`}
          </span>
        </div>
      )}

      {pinResolving && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0,0,0,0.18)',
            zIndex: 3,
            pointerEvents: 'none',
          }}
        />
      )}

      {mapLoadError && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            background: 'rgba(10,10,11,0.88)',
            backdropFilter: 'blur(6px)',
            pointerEvents: 'auto',
          }}
        >
          <span
            style={{
              color: '#fecaca',
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'center',
              maxWidth: 360,
              lineHeight: 1.45,
            }}
          >
            {mapLoadError}
          </span>
        </div>
      )}
    </div>
  );
}
