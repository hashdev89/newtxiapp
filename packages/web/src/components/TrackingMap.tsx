'use client';

import { useEffect, useRef, useState } from 'react';
import Map, { Layer, Marker, NavigationControl, Source } from 'react-map-gl';
import type { MapRef } from 'react-map-gl';
import { SRI_LANKA_DEFAULT_VIEW, type Location } from '@taxi/shared';
import 'mapbox-gl/dist/mapbox-gl.css';

const MAP_STYLE_URL =
  process.env.NEXT_PUBLIC_MAPBOX_STYLE_URL ||
  'mapbox://styles/hashdev89/cmmzqmkp5003801r5d8xs1g35';

const MAPBOX_ZOOM_MAX = 22;
const ZOOM_MAP_NORMAL = MAPBOX_ZOOM_MAX * 0.6;
const ZOOM_WITH_LOCATION = MAPBOX_ZOOM_MAX * 0.7;

const defaultViewState = {
  longitude: SRI_LANKA_DEFAULT_VIEW.longitude,
  latitude: SRI_LANKA_DEFAULT_VIEW.latitude,
  zoom: ZOOM_MAP_NORMAL,
  pitch: 52,
  bearing: 0,
} as const;

type Props = {
  mapboxToken: string;
  pickup: Location;
  dropoff: Location;
  /** Live vehicle position (driver GPS). */
  driverPosition?: { latitude: number; longitude: number } | null;
  /** Optional route line for context. */
  routeCoordinates?: [number, number][] | null;
  /** Ride type icon for the animated marker. */
  rideIcon?: string;
};

/**
 * Read-only map for tracking: pickup/dropoff pins + animated vehicle when driver position is known.
 */
export default function TrackingMap({
  mapboxToken,
  pickup,
  dropoff,
  driverPosition,
  routeCoordinates,
  rideIcon = '🚗',
}: Props) {
  const mapRef = useRef<MapRef>(null);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [bearing, setBearing] = useState(0);

  const prevDriver = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!driverPosition) return;
    const { latitude: lat, longitude: lng } = driverPosition;
    const prev = prevDriver.current;
    if (prev) {
      const dLng = lng - prev.lng;
      const dLat = lat - prev.lat;
      if (Math.abs(dLng) + Math.abs(dLat) > 1e-7) {
        const br = (Math.atan2(dLng, dLat) * 180) / Math.PI;
        setBearing(br);
      }
    }
    prevDriver.current = { lat, lng };
  }, [driverPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pad = 64;
    const coords: [number, number][] = [
      [pickup.longitude, pickup.latitude],
      [dropoff.longitude, dropoff.latitude],
    ];
    if (driverPosition) {
      coords.push([driverPosition.longitude, driverPosition.latitude]);
    }
    const lngs = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      {
        padding: { top: pad, bottom: pad, left: pad, right: pad },
        duration: 800,
        pitch: 48,
        maxZoom: Math.max(ZOOM_WITH_LOCATION, 16),
        minZoom: 4,
      }
    );
  }, [pickup, dropoff, driverPosition?.latitude, driverPosition?.longitude]);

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
          pitch: 55,
          bearing: 0,
        }
      : defaultViewState;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 320,
        borderRadius: 16,
        overflow: 'hidden',
      }}
    >
      <style>{`
        @keyframes taxi-vehicle-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        .taxi-tracking-vehicle-inner {
          animation: taxi-vehicle-float 1.6s ease-in-out infinite;
          filter: drop-shadow(0 4px 6px rgba(0,0,0,0.35));
        }
      `}</style>
      <Map
        ref={mapRef}
        mapboxAccessToken={mapboxToken}
        initialViewState={initial}
        maxPitch={85}
        style={{ width: '100%', height: '100%' }}
        mapStyle={MAP_STYLE_URL}
        onLoad={() => setMapLoadError(null)}
        onError={(e) => {
          setMapLoadError(
            e.error?.message ?? 'Map failed to load. Check NEXT_PUBLIC_MAPBOX_TOKEN and style URL.'
          );
        }}
      >
        <NavigationControl position="top-right" showCompass visualizePitch={true} />

        {pickup && (
          <Marker longitude={pickup.longitude} latitude={pickup.latitude} anchor="bottom">
            <div
              title="Pickup"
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
              title="Dropoff"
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

        {driverPosition && (
          <Marker
            longitude={driverPosition.longitude}
            latitude={driverPosition.latitude}
            anchor="center"
          >
            <div style={{ transform: `rotate(${bearing}deg)` }} title="Driver">
              <div className="taxi-tracking-vehicle-inner" style={{ fontSize: 28, lineHeight: 1 }}>
                {rideIcon}
              </div>
            </div>
          </Marker>
        )}

        {lineData && (
          <Source id="track-route-line" type="geojson" data={lineData}>
            <Layer
              id="track-route-line-layer"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': '#f59e0b',
                'line-width': 5,
                'line-opacity': 0.88,
              }}
            />
          </Source>
        )}
      </Map>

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
          }}
        >
          <span style={{ color: '#fecaca', fontSize: 13, fontWeight: 600, textAlign: 'center' }}>
            {mapLoadError}
          </span>
        </div>
      )}
    </div>
  );
}
