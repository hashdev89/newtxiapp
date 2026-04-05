import { nanoid } from 'nanoid';

const MAPBOX_TOKEN = process.env.MAPBOX_ACCESS_TOKEN ?? '';

/** Further-out pickups stay `pending` until this close to `scheduledAt`, then enter the driver queue as `confirmed`. */
const SCHEDULE_QUEUE_LEAD_MS = 10 * 60 * 1000;
const SCHEDULE_MAX_AHEAD_MS = 90 * 24 * 60 * 60 * 1000;

type LocationBody = {
  latitude: number;
  longitude: number;
  address?: string;
  placeName?: string;
  contextLine?: string;
};

type RideType = 'standard' | 'premium' | 'xl' | 'suv';

type RideStatus =
  | 'pending'
  | 'confirmed'
  | 'driver_assigned'
  | 'en_route_pickup'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

type RideRecord = {
  id: string;
  pickup: LocationBody;
  dropoff: LocationBody;
  rideType: RideType;
  status: RideStatus;
  estimatedFare?: number;
  estimatedDuration?: number;
  finalFare?: number;
  currency?: string;
  customerName?: string;
  customerPhone?: string;
  driverId?: string;
  driverName?: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  driverPhone?: string;
  driverLatitude?: number;
  driverLongitude?: number;
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
};

const rides = new Map<string, RideRecord>();

function activateDueScheduledRides(): void {
  const now = Date.now();
  for (const ride of rides.values()) {
    if (ride.status !== 'pending' || !ride.scheduledAt) continue;
    const t = new Date(ride.scheduledAt).getTime();
    if (Number.isNaN(t)) continue;
    if (t - now <= SCHEDULE_QUEUE_LEAD_MS) {
      ride.status = 'confirmed';
      ride.updatedAt = new Date().toISOString();
      rides.set(ride.id, ride);
    }
  }
}

/** Demo riders/drivers for claim / dashboard (replace with DB + auth later). */
type RiderRecord = {
  id: string;
  name: string;
  rating: number;
  vehicle: string;
  licensePlate: string;
  phone?: string;
};

const riderPool = new Map<string, RiderRecord>();

function seedRiderPool() {
  const seed: RiderRecord[] = [
    {
      id: 'rider-1',
      name: 'Nimal Perera',
      rating: 4.8,
      vehicle: 'Toyota Prius',
      licensePlate: 'CAB-1023',
      phone: '+94 77 111 2222',
    },
    {
      id: 'rider-2',
      name: 'Sanduni Silva',
      rating: 4.9,
      vehicle: 'Honda Fit',
      licensePlate: 'CAB-8891',
      phone: '+94 76 333 4444',
    },
    {
      id: 'rider-3',
      name: 'Kasun Fernando',
      rating: 4.7,
      vehicle: 'Suzuki Wagon R',
      licensePlate: 'CAB-4450',
      phone: '+94 71 555 6666',
    },
  ];
  seed.forEach((r) => riderPool.set(r.id, r));
}
seedRiderPool();

function normalizePhoneDigits(s: string): string {
  return s.replace(/\D/g, '');
}

function findRiderByPhoneDigits(digits: string): RiderRecord | undefined {
  for (const r of riderPool.values()) {
    if (!r.phone) continue;
    if (normalizePhoneDigits(r.phone) === digits) return r;
  }
  return undefined;
}

/** Demo SMS — in-memory codes; real SMS would go here. */
const OTP_TTL_MS = 5 * 60 * 1000;
const SHOW_OTP_IN_RESPONSE = process.env.SHOW_OTP_IN_RESPONSE === '1';
type OtpPurpose = 'rider' | 'customer';
const otpCodes = new Map<string, { code: string; expiresAt: number }>();

function otpStoreKey(purpose: OtpPurpose, phoneDigits: string): string {
  return `${purpose}:${phoneDigits}`;
}

function randomSixDigitOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function otpDemoHint(): string {
  return SHOW_OTP_IN_RESPONSE
    ? 'Demo mode: the verification code is returned by the API and filled in below. Turn off SHOW_OTP_IN_RESPONSE in production.'
    : 'SMS is not sent. Check the dev server console for the OTP, or set SHOW_OTP_IN_RESPONSE=1 on the server (e.g. Vercel env) to fill the code in the form automatically.';
}

function riderToDriverJson(r: RiderRecord) {
  return {
    id: r.id,
    name: r.name,
    rating: r.rating,
    vehicle: r.vehicle,
    licensePlate: r.licensePlate,
    phone: r.phone,
  };
}

/** Rider signup queue — approved entries are moved into `riderPool`. */
type RiderRegistrationRecord = {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  licensePlate: string;
  createdAt: string;
};
const riderRegistrationsPending = new Map<string, RiderRegistrationRecord>();

function findPendingRegistrationByPhoneDigits(digits: string): RiderRegistrationRecord | undefined {
  for (const r of riderRegistrationsPending.values()) {
    if (normalizePhoneDigits(r.phone) === digits) return r;
  }
  return undefined;
}

function phoneDigitsInRiderPool(digits: string): boolean {
  return findRiderByPhoneDigits(digits) != null;
}

/** Distance between two WGS84 points in km (for “nearby” open rides). */
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function requireMapbox(): string {
  if (!MAPBOX_TOKEN) {
    throw new Error('MAPBOX_ACCESS_TOKEN is not set (add it in Vercel env or .env.local for Next.js)');
  }
  return MAPBOX_TOKEN;
}

/** Center of Sri Lanka bbox — avoids biasing all searches toward Colombo (hurts Kandy, Jaffna, etc.). */
const SRI_LANKA_PROXIMITY_CENTER = '80.72,7.92' as const;

type ForwardGeocodeFeature = {
  id: string;
  place_name: string;
  text?: string;
  center: [number, number];
  place_type: string[];
  relevance?: number;
  context?: Array<{ id: string; text: string; short_code?: string }>;
};

/** Smaller number = show first when user clearly searches for a place / street / building. */
const FORWARD_TYPE_PRIORITY: Record<string, number> = {
  address: 0,
  poi: 1,
  neighborhood: 2,
  locality: 3,
  place: 4,
  district: 5,
  postcode: 6,
  region: 7,
};

function bestForwardTypeRank(placeTypes: string[]): number {
  if (!placeTypes.length) return 99;
  return Math.min(...placeTypes.map((t) => FORWARD_TYPE_PRIORITY[t] ?? 99));
}

const QUERY_STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'in',
  'at',
  'near',
  'of',
  'and',
  'or',
  'to',
  'sri',
  'lanka',
  'lk',
]);

/** Words that suggest the user wants a specific venue / street, not only a city name. */
function querySuggestsSpecificPlace(q: string): boolean {
  const s = q.toLowerCase();
  return (
    /\b(hospital|general|medical|clinic|health|doctor|nursing|pharmacy|dental|labs?)\b/.test(s) ||
    /\b(temple|church|mosque|kovil|school|college|university|campus)\b/.test(s) ||
    /\b(hotel|motel|guest|restaurant|cafe|mall|supermarket|station|airport|museum|park|police|court)\b/.test(s) ||
    /\b(bank|atm|embassy|post\s*office)\b/.test(s)
  );
}

function meaningfulQueryTokens(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9\u0d80-\u0dff]+/i)
    .filter((t) => t.length > 2 && !QUERY_STOPWORDS.has(t));
}

/** Prefer results whose full label contains more of the user's search terms (e.g. "Kandy" + "General" + "Hospital"). */
function tokenMatchScore(placeName: string, query: string): number {
  const tokens = meaningfulQueryTokens(query);
  if (!tokens.length) return 0;
  const name = placeName.toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (name.includes(t)) score += 1;
  }
  return score;
}

function sortForwardGeocodeFeatures(features: ForwardGeocodeFeature[], query: string): ForwardGeocodeFeature[] {
  const boost = querySuggestsSpecificPlace(query);
  return [...features].sort((a, b) => {
    if (boost) {
      const ra = bestForwardTypeRank(a.place_type);
      const rb = bestForwardTypeRank(b.place_type);
      if (ra !== rb) return ra - rb;
    }
    const ta = tokenMatchScore(a.place_name, query);
    const tb = tokenMatchScore(b.place_name, query);
    if (ta !== tb) return tb - ta;
    const rea = a.relevance ?? 0;
    const reb = b.relevance ?? 0;
    return reb - rea;
  });
}

/** Mapbox forward geocode tuned for Sri Lanka: country filter, bbox, island-centered proximity, rich place types */
async function mapboxGeocode(query: string, limit = 10) {
  const token = requireMapbox();
  const safeLimit = Math.min(Math.max(limit, 1), 10);

  const path = encodeURIComponent(query);
  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${path}.json`
  );
  url.searchParams.set('access_token', token);
  url.searchParams.set('limit', String(safeLimit));
  url.searchParams.set('country', 'lk');
  // Island center — NOT Colombo — so POIs in Kandy/Jaffna/Galle rank fairly vs "Province/region" for the same name
  url.searchParams.set('proximity', SRI_LANKA_PROXIMITY_CENTER);
  url.searchParams.set('bbox', '79.52,5.92,81.92,9.92');
  // POI + address first in list so Mapbox retrieves them; we re-rank below for hospital/landmark queries
  url.searchParams.set(
    'types',
    'poi,address,neighborhood,locality,place,district,postcode,region'
  );
  url.searchParams.set('language', 'en');
  url.searchParams.set('autocomplete', 'true');

  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Mapbox geocode failed: ${res.status} ${text}`);
  }
  const data = (await res.json()) as { features: ForwardGeocodeFeature[] };
  data.features = sortForwardGeocodeFeatures(data.features, query);
  return data;
}

function mapboxFeatureToResult(
  f: {
    id: string;
    place_name: string;
    text?: string;
    center: [number, number];
    place_type: string[];
    context?: Array<{ id: string; text: string; short_code?: string }>;
  },
  /** Override coordinates (e.g. exact map tap) */
  exact?: { lng: number; lat: number }
) {
  const contextLine =
    f.context?.map((c) => c.text).filter(Boolean).join(' · ') || undefined;
  const lng = exact?.lng ?? f.center[0];
  const lat = exact?.lat ?? f.center[1];
  return {
    id: f.id,
    /** Full Mapbox label: road + building/POI + area + city + district + postcode */
    placeName: f.place_name.trim(),
    /** Primary name (`text`): street line, POI title, or place name */
    address: f.text?.trim(),
    center: { lng, lat },
    contextLine,
    featureTypes: f.place_type?.length ? [...f.place_type] : undefined,
  };
}

/** Prefer street-level addresses, then POIs, then larger areas (reverse geocode). */
const REVERSE_TYPE_PRIORITY: Record<string, number> = {
  address: 0,
  poi: 1,
  neighborhood: 2,
  locality: 3,
  place: 4,
  district: 5,
  region: 6,
  postcode: 7,
};

function pickBestReverseFeature<
  T extends { place_type: string[]; relevance?: number }
>(features: T[]): T | undefined {
  if (!features.length) return undefined;
  return [...features].sort((a, b) => {
    const score = (f: T) =>
      Math.min(...f.place_type.map((t) => REVERSE_TYPE_PRIORITY[t] ?? 99));
    const s = score(a) - score(b);
    if (s !== 0) return s;
    const ra = a.relevance ?? 0;
    const rb = b.relevance ?? 0;
    return rb - ra;
  })[0];
}

async function mapboxReverseGeocode(lng: number, lat: number) {
  const token = requireMapbox();
  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json`
  );
  url.searchParams.set('access_token', token);
  url.searchParams.set('country', 'lk');
  // Reverse geocoding: `limit` may only be used with a *single* `types` value (Mapbox 422 otherwise).
  // Omit limit; we still take the first/best feature below.
  url.searchParams.set(
    'types',
    'address,poi,neighborhood,locality,place,district,postcode,region'
  );
  url.searchParams.set('language', 'en');

  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Mapbox reverse geocode failed: ${res.status} ${text}`);
  }
  return res.json() as Promise<{
    features: Array<{
      id: string;
      place_name: string;
      text?: string;
      center: [number, number];
      place_type: string[];
      relevance?: number;
      context?: Array<{ id: string; text: string; short_code?: string }>;
    }>;
  }>;
}

async function mapboxDirections(pickup: LocationBody, dropoff: LocationBody) {
  const token = requireMapbox();
  const coords = `${pickup.longitude},${pickup.latitude};${dropoff.longitude},${dropoff.latitude}`;
  const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?geometries=geojson&overview=full&access_token=${token}`;
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Mapbox directions failed: ${res.status} ${text}`);
  }
  const data = (await res.json()) as {
    routes: Array<{
      distance: number;
      duration: number;
      geometry: { coordinates: [number, number][] };
    }>;
    code?: string;
  };
  if (!data.routes?.length) {
    throw new Error('No route found between these points');
  }
  const r = data.routes[0];
  return {
    distanceMeters: r.distance,
    durationSeconds: r.duration,
    geometry: { coordinates: r.geometry.coordinates },
  };
}

/** Simple fare model: base + per km + per minute (tune for your market) */
function estimateFare(distanceMeters: number, durationSeconds: number, rideType: RideType) {
  const km = distanceMeters / 1000;
  const minutes = durationSeconds / 60;
  const multipliers: Record<RideType, number> = {
    standard: 1,
    premium: 1.35,
    xl: 1.2,
    suv: 1.25,
  };
  const base = 2.5;
  const perKm = 1.2;
  const perMin = 0.25;
  const raw = base + km * perKm + minutes * perMin;
  const fare = raw * multipliers[rideType];
  const rounded = Math.round(fare * 100) / 100;
  return { minFare: rounded, maxFare: Math.round((rounded + 3) * 100) / 100 };
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? '*';
  return {
    'Access-Control-Allow-Origin': origin === '*' ? '*' : origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function json(
  data: unknown,
  request: Request,
  init?: { status?: number; headers?: Record<string, string> }
): Response {
  const h = new Headers({ 'Content-Type': 'application/json', ...corsHeaders(request), ...init?.headers });
  return new Response(JSON.stringify(data), { status: init?.status ?? 200, headers: h });
}

function parseApiSegments(pathname: string): string[] {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'api') return parts.slice(1);
  return parts;
}

export function getHealthJson(): Record<string, unknown> {
  return {
    ok: true,
    mapboxConfigured: Boolean(MAPBOX_TOKEN),
    otpDelivery: 'console',
  };
}

function touchRide(ride: RideRecord) {
  ride.updatedAt = new Date().toISOString();
  rides.set(ride.id, ride);
}

function readRiderIdFromBody(body: unknown): string | null {
  const b = body as { riderId?: string };
  const id = typeof b?.riderId === 'string' ? b.riderId.trim() : '';
  return id || null;
}

export async function handleTaxiApiRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: new Headers(corsHeaders(request)) });
  }

  const url = new URL(request.url);
  if (request.method === 'GET' && /^\/health\/?$/.test(url.pathname)) {
    return json(getHealthJson(), request);
  }

  activateDueScheduledRides();

  const segs = parseApiSegments(url.pathname);
  const method = request.method;
  const sp = url.searchParams;

  let body: unknown = undefined;
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    try {
      const text = await request.text();
      body = text ? JSON.parse(text) : undefined;
    } catch {
      return json({ error: 'Invalid JSON' }, request, { status: 400 });
    }
  }

  try {
    if (method === 'GET' && segs.length === 1 && segs[0] === 'geocode') {
      const q = String(sp.get('q') ?? '').trim();
      if (!q) return json({ error: 'Missing query parameter q' }, request, { status: 400 });
      if (q.length < 2) return json({ features: [] }, request);
      const limitRaw = Number(sp.get('limit'));
      const limit = Number.isFinite(limitRaw) ? limitRaw : 10;
      const data = await mapboxGeocode(q, limit);
      const features = data.features.map((f) => mapboxFeatureToResult(f));
      return json({ features }, request);
    }

    if (method === 'GET' && segs.length === 1 && segs[0] === 'reverse') {
      const lng = Number(sp.get('lng'));
      const lat = Number(sp.get('lat'));
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
        return json({ error: 'Query parameters lng and lat are required' }, request, { status: 400 });
      }
      const data = await mapboxReverseGeocode(lng, lat);
      const f = pickBestReverseFeature(data.features);
      if (!f) {
        return json(
          {
            feature: {
              id: `pin-${lng.toFixed(6)}-${lat.toFixed(6)}`,
              placeName: `Pinned location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
              center: { lng, lat },
            },
          },
          request
        );
      }
      return json({ feature: mapboxFeatureToResult(f, { lng, lat }) }, request);
    }

    if (method === 'POST' && segs.length === 1 && segs[0] === 'fare-estimate') {
      const { pickup, dropoff, rideType } = body as {
        pickup?: LocationBody;
        dropoff?: LocationBody;
        rideType?: RideType;
      };
      if (!pickup || !dropoff) {
        return json({ error: 'pickup and dropoff required' }, request, { status: 400 });
      }
      const rt = rideType ?? 'standard';
      const route = await mapboxDirections(pickup, dropoff);
      const { minFare, maxFare } = estimateFare(route.distanceMeters, route.durationSeconds, rt);
      return json(
        {
          minFare,
          maxFare,
          currency: 'USD',
          estimatedDuration: Math.round(route.durationSeconds / 60),
          distanceMeters: route.distanceMeters,
          durationSeconds: route.durationSeconds,
          geometry: route.geometry,
        },
        request
      );
    }

    if (method === 'POST' && segs.length === 1 && segs[0] === 'rides') {
      const { pickup, dropoff, rideType, customerName, customerPhone, scheduledAt: scheduledAtRaw } = body as {
        pickup?: LocationBody;
        dropoff?: LocationBody;
        rideType?: RideType;
        customerName?: string;
        customerPhone?: string;
        scheduledAt?: string;
      };
      if (!pickup || !dropoff) {
        return json({ error: 'pickup and dropoff required' }, request, { status: 400 });
      }
      const rt = rideType ?? 'standard';
      const route = await mapboxDirections(pickup, dropoff);
      const { minFare } = estimateFare(route.distanceMeters, route.durationSeconds, rt);
      const id = nanoid();
      const now = new Date().toISOString();
      const nowMs = Date.now();
      let scheduledAt: string | undefined;
      if (typeof scheduledAtRaw === 'string' && scheduledAtRaw.trim()) {
        const t = new Date(scheduledAtRaw.trim()).getTime();
        if (Number.isNaN(t)) {
          return json({ error: 'Invalid scheduled pickup time' }, request, { status: 400 });
        }
        if (t <= nowMs) {
          return json({ error: 'Pickup time must be in the future' }, request, { status: 400 });
        }
        if (t - nowMs > SCHEDULE_MAX_AHEAD_MS) {
          return json({ error: 'Pickup time is too far in the future' }, request, { status: 400 });
        }
        scheduledAt = new Date(t).toISOString();
      }
      const msUntilPickup = scheduledAt != null ? new Date(scheduledAt).getTime() - nowMs : 0;
      const queueAsPending = scheduledAt != null && msUntilPickup > SCHEDULE_QUEUE_LEAD_MS;
      const ride: RideRecord = {
        id,
        pickup: { ...pickup, placeName: pickup.placeName ?? pickup.address },
        dropoff: { ...dropoff, placeName: dropoff.placeName ?? dropoff.address },
        rideType: rt,
        status: queueAsPending ? 'pending' : 'confirmed',
        estimatedFare: minFare,
        estimatedDuration: Math.round(route.durationSeconds / 60),
        customerName: typeof customerName === 'string' ? customerName.trim() || undefined : undefined,
        customerPhone: typeof customerPhone === 'string' ? customerPhone.trim() || undefined : undefined,
        ...(scheduledAt ? { scheduledAt } : {}),
        createdAt: now,
        updatedAt: now,
      };
      rides.set(id, ride);
      return json(ride, request, { status: 201 });
    }

    if (method === 'GET' && segs.length === 2 && segs[0] === 'rides' && segs[1] === 'open') {
      const open = [...rides.values()].filter((r) => r.status === 'confirmed');
      open.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return json(open, request);
    }

    if (method === 'GET' && segs.length === 2 && segs[0] === 'rides' && segs[1] === 'lookup') {
      const raw = String(sp.get('phone') ?? '').trim();
      const want = normalizePhoneDigits(raw);
      if (!want || want.length < 6) {
        return json({ error: 'Provide a valid phone number (at least 6 digits)' }, request, { status: 400 });
      }
      const matched = [...rides.values()].filter((r) => {
        if (!r.customerPhone) return false;
        return normalizePhoneDigits(r.customerPhone) === want;
      });
      matched.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return json(matched, request);
    }

    if (method === 'GET' && segs.length === 2 && segs[0] === 'rides' && segs[1] === 'nearby') {
      const lat = Number(sp.get('lat'));
      const lng = Number(sp.get('lng'));
      const radiusRaw = Number(sp.get('radiusKm'));
      const radiusKm = Number.isFinite(radiusRaw) && radiusRaw > 0 ? Math.min(radiusRaw, 200) : 15;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return json({ error: 'Query parameters lat and lng are required' }, request, { status: 400 });
      }
      const nearby = [...rides.values()].filter((r) => {
        if (r.status !== 'confirmed') return false;
        const p = r.pickup;
        return haversineKm(p.latitude, p.longitude, lat, lng) <= radiusKm;
      });
      nearby.sort((a, b) => {
        const da = haversineKm(a.pickup.latitude, a.pickup.longitude, lat, lng);
        const db = haversineKm(b.pickup.latitude, b.pickup.longitude, lat, lng);
        return da - db;
      });
      return json(nearby, request);
    }

    if (method === 'GET' && segs.length === 1 && segs[0] === 'rides') {
      const all = [...rides.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return json(all, request);
    }

    if (method === 'GET' && segs.length === 2 && segs[0] === 'rides') {
      const id = segs[1];
      const ride = rides.get(id);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      return json(ride, request);
    }

    if (method === 'GET' && segs.length === 1 && segs[0] === 'riders') {
      return json([...riderPool.values()], request);
    }

    if (method === 'POST' && segs.length === 2 && segs[0] === 'riders' && segs[1] === 'register') {
      const { name, phone, vehicle, licensePlate } = body as Record<string, unknown>;
      const n = typeof name === 'string' ? name.trim() : '';
      const p = typeof phone === 'string' ? phone.trim() : '';
      const v = typeof vehicle === 'string' ? vehicle.trim() : '';
      const lp = typeof licensePlate === 'string' ? licensePlate.trim() : '';
      if (!n || !p || !v || !lp) {
        return json({ error: 'name, phone, vehicle, and license plate are required' }, request, { status: 400 });
      }
      const digits = normalizePhoneDigits(p);
      if (digits.length < 6) {
        return json({ error: 'Phone must have at least 6 digits' }, request, { status: 400 });
      }
      if (phoneDigitsInRiderPool(digits)) {
        return json({ error: 'This phone number is already registered as a driver' }, request, { status: 400 });
      }
      if (findPendingRegistrationByPhoneDigits(digits)) {
        return json(
          { error: 'An application with this phone number is already pending approval' },
          request,
          { status: 400 }
        );
      }
      const rid = `reg-${nanoid(10)}`;
      const now = new Date().toISOString();
      const rec: RiderRegistrationRecord = { id: rid, name: n, phone: p, vehicle: v, licensePlate: lp, createdAt: now };
      riderRegistrationsPending.set(rid, rec);
      return json(rec, request, { status: 201 });
    }

    if (method === 'GET' && segs.length === 3 && segs[0] === 'riders' && segs[1] === 'registrations' && segs[2] === 'pending') {
      const list = [...riderRegistrationsPending.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return json(list, request);
    }

    if (
      method === 'POST' &&
      segs.length === 4 &&
      segs[0] === 'riders' &&
      segs[1] === 'registrations' &&
      segs[3] === 'approve'
    ) {
      const id = segs[2];
      const reg = riderRegistrationsPending.get(id);
      if (!reg) return json({ error: 'Application not found' }, request, { status: 404 });
      const digits = normalizePhoneDigits(reg.phone);
      if (phoneDigitsInRiderPool(digits)) {
        riderRegistrationsPending.delete(id);
        return json({ error: 'This phone is already in the driver pool' }, request, { status: 409 });
      }
      const riderId = `rider-${nanoid(10)}`;
      const rider: RiderRecord = {
        id: riderId,
        name: reg.name,
        rating: 5,
        vehicle: reg.vehicle,
        licensePlate: reg.licensePlate,
        phone: reg.phone,
      };
      riderPool.set(riderId, rider);
      riderRegistrationsPending.delete(id);
      return json({ ok: true, rider: riderToDriverJson(rider) }, request);
    }

    if (
      method === 'POST' &&
      segs.length === 4 &&
      segs[0] === 'riders' &&
      segs[1] === 'registrations' &&
      segs[3] === 'reject'
    ) {
      const id = segs[2];
      if (!riderRegistrationsPending.has(id)) {
        return json({ error: 'Application not found' }, request, { status: 404 });
      }
      riderRegistrationsPending.delete(id);
      return json({ ok: true }, request);
    }

    if (method === 'POST' && segs.length === 2 && segs[0] === 'otp' && segs[1] === 'send') {
      const { phone, purpose } = body as { phone?: string; purpose?: OtpPurpose };
      if (purpose !== 'rider' && purpose !== 'customer') {
        return json({ error: 'purpose must be "rider" or "customer"' }, request, { status: 400 });
      }
      const raw = typeof phone === 'string' ? phone.trim() : '';
      const digits = normalizePhoneDigits(raw);
      if (!digits || digits.length < 6) {
        return json({ error: 'Enter a valid phone number (at least 6 digits)' }, request, { status: 400 });
      }
      if (purpose === 'rider') {
        if (findPendingRegistrationByPhoneDigits(digits)) {
          return json(
            {
              error:
                'Your driver application is still pending approval. Ask the company to confirm it on the dashboard, then try signing in again.',
            },
            request,
            { status: 400 }
          );
        }
        const rider = findRiderByPhoneDigits(digits);
        if (!rider) {
          return json(
            {
              error:
                'No driver account for this number. Submit a registration from the Rider page or use an approved phone.',
            },
            request,
            { status: 400 }
          );
        }
      }
      const code = randomSixDigitOtp();
      const expiresAt = Date.now() + OTP_TTL_MS;
      otpCodes.set(otpStoreKey(purpose, digits), { code, expiresAt });
      console.log(`[OTP] purpose=${purpose} digits=${digits} code=${code} (expires in ${OTP_TTL_MS / 1000}s)`);
      const ob: {
        ok: boolean;
        expiresInSeconds: number;
        devOtp?: string;
        demoHint?: string;
      } = {
        ok: true,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        demoHint: otpDemoHint(),
      };
      if (SHOW_OTP_IN_RESPONSE) ob.devOtp = code;
      return json(ob, request);
    }

    if (method === 'POST' && segs.length === 2 && segs[0] === 'otp' && segs[1] === 'verify') {
      const { phone, purpose, code } = body as { phone?: string; purpose?: OtpPurpose; code?: string };
      if (purpose !== 'rider' && purpose !== 'customer') {
        return json({ error: 'purpose must be "rider" or "customer"' }, request, { status: 400 });
      }
      const raw = typeof phone === 'string' ? phone.trim() : '';
      const digits = normalizePhoneDigits(raw);
      const codeStr = typeof code === 'string' ? code.trim() : '';
      if (!digits || digits.length < 6) {
        return json({ error: 'Enter a valid phone number' }, request, { status: 400 });
      }
      if (!/^\d{6}$/.test(codeStr)) {
        return json({ error: 'Enter the 6-digit code' }, request, { status: 400 });
      }
      const key = otpStoreKey(purpose, digits);
      const entry = otpCodes.get(key);
      if (!entry || entry.code !== codeStr) {
        return json({ error: 'Invalid or expired code' }, request, { status: 400 });
      }
      if (Date.now() > entry.expiresAt) {
        otpCodes.delete(key);
        return json({ error: 'Invalid or expired code' }, request, { status: 400 });
      }
      otpCodes.delete(key);
      if (purpose === 'rider') {
        const rider = findRiderByPhoneDigits(digits);
        if (!rider) {
          return json({ error: 'Rider not found' }, request, { status: 400 });
        }
        return json({ ok: true, rider: riderToDriverJson(rider) }, request);
      }
      return json({ ok: true, verifiedPhone: raw || digits }, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'cancel') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      if (ride.status === 'completed' || ride.status === 'cancelled') {
        return json({ error: 'Ride cannot be cancelled in this state' }, request, { status: 400 });
      }
      ride.status = 'cancelled';
      touchRide(ride);
      return json(ride, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'claim') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      const riderId = readRiderIdFromBody(body);
      if (!riderId) return json({ error: 'riderId required' }, request, { status: 400 });
      const rider = riderPool.get(riderId);
      if (!rider) return json({ error: 'Unknown rider' }, request, { status: 400 });
      if (ride.status !== 'confirmed') {
        return json({ error: 'Ride is not available to claim' }, request, { status: 400 });
      }
      ride.driverId = rider.id;
      ride.driverName = rider.name;
      ride.vehiclePlate = rider.licensePlate;
      ride.vehicleModel = rider.vehicle;
      ride.driverPhone = rider.phone;
      ride.status = 'driver_assigned';
      touchRide(ride);
      return json(ride, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'assign') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      const riderId = readRiderIdFromBody(body);
      if (!riderId) return json({ error: 'riderId required' }, request, { status: 400 });
      const rider = riderPool.get(riderId);
      if (!rider) return json({ error: 'Unknown rider' }, request, { status: 400 });
      if (ride.status !== 'confirmed') {
        return json({ error: 'Can only assign rides that are waiting for a rider' }, request, { status: 400 });
      }
      ride.driverId = rider.id;
      ride.driverName = rider.name;
      ride.vehiclePlate = rider.licensePlate;
      ride.vehicleModel = rider.vehicle;
      ride.driverPhone = rider.phone;
      ride.status = 'driver_assigned';
      touchRide(ride);
      return json(ride, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'start') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      const riderId = readRiderIdFromBody(body);
      if (!riderId) return json({ error: 'riderId required' }, request, { status: 400 });
      if (ride.driverId !== riderId) {
        return json({ error: 'This ride is assigned to another rider' }, request, { status: 403 });
      }
      if (ride.status !== 'driver_assigned' && ride.status !== 'en_route_pickup') {
        return json({ error: 'Start pickup only when assigned or already heading to pickup' }, request, {
          status: 400,
        });
      }
      ride.status = 'in_progress';
      touchRide(ride);
      return json(ride, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'en-route') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      const riderId = readRiderIdFromBody(body);
      if (!riderId) return json({ error: 'riderId required' }, request, { status: 400 });
      if (ride.driverId !== riderId) {
        return json({ error: 'This ride is assigned to another rider' }, request, { status: 403 });
      }
      if (ride.status !== 'driver_assigned') {
        return json({ error: 'Mark en route only while assigned and before pickup' }, request, { status: 400 });
      }
      ride.status = 'en_route_pickup';
      touchRide(ride);
      return json(ride, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'rider-location') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      const riderId = readRiderIdFromBody(body);
      const { latitude, longitude } = body as { latitude?: number; longitude?: number };
      if (!riderId) return json({ error: 'riderId required' }, request, { status: 400 });
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return json({ error: 'latitude and longitude required' }, request, { status: 400 });
      }
      if (ride.driverId !== riderId) {
        return json({ error: 'This ride is assigned to another rider' }, request, { status: 403 });
      }
      const ok =
        ride.status === 'driver_assigned' ||
        ride.status === 'en_route_pickup' ||
        ride.status === 'in_progress';
      if (!ok) {
        return json({ error: 'Location updates only while assigned or on trip' }, request, { status: 400 });
      }
      ride.driverLatitude = latitude;
      ride.driverLongitude = longitude;
      touchRide(ride);
      return json(ride, request);
    }

    if (method === 'POST' && segs.length === 3 && segs[0] === 'rides' && segs[2] === 'complete') {
      const ride = rides.get(segs[1]);
      if (!ride) return json({ error: 'Not found' }, request, { status: 404 });
      const riderId = readRiderIdFromBody(body);
      if (!riderId) return json({ error: 'riderId required' }, request, { status: 400 });
      if (ride.driverId !== riderId) {
        return json({ error: 'This ride is assigned to another rider' }, request, { status: 403 });
      }
      if (ride.status !== 'in_progress') {
        return json({ error: 'Complete only works while the journey is in progress' }, request, { status: 400 });
      }
      ride.status = 'completed';
      ride.finalFare = ride.estimatedFare;
      ride.currency = 'USD';
      touchRide(ride);
      return json(ride, request);
    }

    return json({ error: 'Not found' }, request, { status: 404 });
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'Request failed' }, request, { status: 500 });
  }
}
