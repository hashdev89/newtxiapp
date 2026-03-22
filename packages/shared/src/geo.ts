/**
 * Sri Lanka–focused map defaults (search is further constrained in the API via Mapbox).
 * Coordinates: WGS84
 */

/** Approximate bounding box: minLng, minLat, maxLng, maxLat */
export const SRI_LANKA_BBOX = [79.52, 5.92, 81.92, 9.92] as const;

/** Island overview for empty map state */
export const SRI_LANKA_DEFAULT_VIEW = {
  longitude: 80.77,
  latitude: 7.87,
  zoom: 6.85,
} as const;

/** Colombo area — used as proximity bias for geocoding on the server */
export const SRI_LANKA_PROXIMITY = {
  lng: 79.8612,
  lat: 6.9271,
} as const;

export const GEO_REGION_NAME = 'Sri Lanka' as const;

/** Human-readable labels for Mapbox `place_type` values (search + map pins). */
export const PLACE_TYPE_LABELS: Record<string, string> = {
  address: 'Street / road address',
  poi: 'Building / landmark / business',
  neighborhood: 'Neighborhood',
  locality: 'Town / suburb',
  place: 'City / town',
  district: 'District',
  region: 'Province / region',
  postcode: 'Postal code',
  country: 'Country',
};

/** Full single-line address for UI — prefers Mapbox `place_name` stored as `placeName`. */
export function formatFullAddress(loc: {
  placeName?: string;
  address?: string;
  contextLine?: string;
}): string {
  const main = loc.placeName?.trim();
  if (main) return main;
  const parts = [loc.address?.trim(), loc.contextLine?.trim()].filter(Boolean);
  return parts.join(', ') || '';
}

/** Short subtitle for autocomplete rows (types + optional extra context). */
export function describePlaceTypes(types: string[] | undefined): string {
  if (!types?.length) return '';
  return types.map((t) => PLACE_TYPE_LABELS[t] ?? t.replace(/_/g, ' ')).join(' · ');
}
