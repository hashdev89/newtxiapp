import 'dotenv/config';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { nanoid } from 'nanoid';
import twilio from 'twilio';

const PORT = Number(process.env.PORT) || 4000;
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

/** Twilio — optional; if unset, OTP is only logged (demo). */
const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID?.trim();
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN?.trim();
/** Your Twilio number in E.164, e.g. +15551234567 */
const TWILIO_PHONE_NUMBER = process.env.TWILIO_PHONE_NUMBER?.trim();
/** Or use a Messaging Service (SID starts with MG…) instead of TWILIO_PHONE_NUMBER */
const TWILIO_MESSAGING_SERVICE_SID = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
/** When user omits +country, prepend this (default 94 = Sri Lanka). */
const TWILIO_DEFAULT_COUNTRY_CODE = (process.env.TWILIO_DEFAULT_COUNTRY_CODE ?? '94').replace(/\D/g, '');

function isTwilioConfigured(): boolean {
  return Boolean(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && (TWILIO_PHONE_NUMBER || TWILIO_MESSAGING_SERVICE_SID));
}

/** Which env vars are still unset (for /health + OTP hint — no secrets). */
function twilioMissingEnvVars(): string[] {
  const m: string[] = [];
  if (!TWILIO_ACCOUNT_SID) m.push('TWILIO_ACCOUNT_SID');
  if (!TWILIO_AUTH_TOKEN) m.push('TWILIO_AUTH_TOKEN');
  if (!TWILIO_PHONE_NUMBER && !TWILIO_MESSAGING_SERVICE_SID) {
    m.push('TWILIO_PHONE_NUMBER (or TWILIO_MESSAGING_SERVICE_SID=MG…)');
  }
  return m;
}

function otpDemoHint(): string {
  if (isTwilioConfigured()) {
    return 'We sent a text message to your phone.';
  }
  const miss = twilioMissingEnvVars();
  return (
    `SMS not enabled. Set these in packages/api/.env (not packages/web/.env), then restart the API: ${miss.join(', ')}. ` +
    `Until then, the code is printed in the API server terminal.`
  );
}

function getTwilioClient(): ReturnType<typeof twilio> | null {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) return null;
  return twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
}

/**
 * Best-effort E.164 for Twilio `to`. If the user typed +…, use digits as international.
 * Otherwise prepend default country code (strip leading 0 on national numbers).
 */
function toE164ForSms(raw: string): string {
  let d = normalizePhoneDigits(raw);
  if (!d) return '';
  if (raw.trim().startsWith('+')) {
    return `+${d}`;
  }
  const cc = TWILIO_DEFAULT_COUNTRY_CODE;
  if (d.startsWith('0')) d = d.slice(1);
  if (cc && d.startsWith(cc)) return `+${d}`;
  if (cc) return `+${cc}${d}`;
  return `+${d}`;
}

async function sendOtpSms(toE164: string, code: string, purpose: OtpPurpose): Promise<void> {
  const client = getTwilioClient();
  if (!client) return;
  const label = purpose === 'rider' ? 'driver' : 'TaxiGo';
  const body = `${label} verification code: ${code}. Valid 5 minutes. Do not share this code.`;
  if (TWILIO_MESSAGING_SERVICE_SID) {
    await client.messages.create({
      messagingServiceSid: TWILIO_MESSAGING_SERVICE_SID,
      to: toE164,
      body,
    });
    return;
  }
  if (TWILIO_PHONE_NUMBER) {
    await client.messages.create({
      from: TWILIO_PHONE_NUMBER,
      to: toE164,
      body,
    });
  }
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
    throw new Error('MAPBOX_ACCESS_TOKEN is not set on the API server');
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

const app = express();
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());
app.use('/api', (_req, _res, next) => {
  activateDueScheduledRides();
  next();
});

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    mapboxConfigured: Boolean(MAPBOX_TOKEN),
    twilioSmsConfigured: isTwilioConfigured(),
    ...(isTwilioConfigured()
      ? {}
      : { twilioEnvMissing: twilioMissingEnvVars() }),
  });
});

app.get('/api/geocode', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q ?? '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Missing query parameter q' });
    }
    if (q.length < 2) {
      return res.json({ features: [] });
    }
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 10;
    const data = await mapboxGeocode(q, limit);
    const features = data.features.map((f) => mapboxFeatureToResult(f));
    res.json({ features });
  } catch (e) {
    console.error(e);
    res.status(500).json({
      error: e instanceof Error ? e.message : 'Geocoding failed',
    });
  }
});

app.get('/api/reverse', async (req: Request, res: Response) => {
  try {
    const lng = Number(req.query.lng);
    const lat = Number(req.query.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return res.status(400).json({ error: 'Query parameters lng and lat are required' });
    }
    const data = await mapboxReverseGeocode(lng, lat);
    const f = pickBestReverseFeature(data.features);
    if (!f) {
      return res.json({
        feature: {
          id: `pin-${lng.toFixed(6)}-${lat.toFixed(6)}`,
          placeName: `Pinned location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          center: { lng, lat },
        },
      });
    }
    res.json({
      feature: mapboxFeatureToResult(f, { lng, lat }),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({
      error: e instanceof Error ? e.message : 'Reverse geocoding failed',
    });
  }
});

app.post('/api/fare-estimate', async (req: Request, res: Response) => {
  try {
    const { pickup, dropoff, rideType } = req.body as {
      pickup?: LocationBody;
      dropoff?: LocationBody;
      rideType?: RideType;
    };
    if (!pickup || !dropoff) {
      return res.status(400).json({ error: 'pickup and dropoff required' });
    }
    const rt = rideType ?? 'standard';
    const route = await mapboxDirections(pickup, dropoff);
    const { minFare, maxFare } = estimateFare(
      route.distanceMeters,
      route.durationSeconds,
      rt
    );
    res.json({
      minFare,
      maxFare,
      currency: 'USD',
      estimatedDuration: Math.round(route.durationSeconds / 60),
      distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds,
      geometry: route.geometry,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({
      error: e instanceof Error ? e.message : 'Fare estimate failed',
    });
  }
});

app.post('/api/rides', async (req: Request, res: Response) => {
  try {
    const { pickup, dropoff, rideType, customerName, customerPhone, scheduledAt: scheduledAtRaw } = req.body as {
      pickup?: LocationBody;
      dropoff?: LocationBody;
      rideType?: RideType;
      customerName?: string;
      customerPhone?: string;
      scheduledAt?: string;
    };
    if (!pickup || !dropoff) {
      return res.status(400).json({ error: 'pickup and dropoff required' });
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
        return res.status(400).json({ error: 'Invalid scheduled pickup time' });
      }
      if (t <= nowMs) {
        return res.status(400).json({ error: 'Pickup time must be in the future' });
      }
      if (t - nowMs > SCHEDULE_MAX_AHEAD_MS) {
        return res.status(400).json({ error: 'Pickup time is too far in the future' });
      }
      scheduledAt = new Date(t).toISOString();
    }

    const msUntilPickup = scheduledAt != null ? new Date(scheduledAt).getTime() - nowMs : 0;
    const queueAsPending = scheduledAt != null && msUntilPickup > SCHEDULE_QUEUE_LEAD_MS;

    const ride: RideRecord = {
      id,
      pickup: {
        ...pickup,
        placeName: pickup.placeName ?? pickup.address,
      },
      dropoff: {
        ...dropoff,
        placeName: dropoff.placeName ?? dropoff.address,
      },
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
    res.status(201).json(ride);
  } catch (e) {
    console.error(e);
    res.status(500).json({
      error: e instanceof Error ? e.message : 'Could not create ride',
    });
  }
});

/** Rides waiting for a rider (booking confirmed, no driver yet). */
app.get('/api/rides/open', (_req: Request, res: Response) => {
  const open = [...rides.values()].filter((r) => r.status === 'confirmed');
  open.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(open);
});

/** Company / manager: all rides. */
app.get('/api/rides', (_req: Request, res: Response) => {
  const all = [...rides.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(all);
});

/** Customer: list rides matching booking phone (digits only; no login). */
app.get('/api/rides/lookup', (req: Request, res: Response) => {
  const raw = String(req.query.phone ?? '').trim();
  const want = normalizePhoneDigits(raw);
  if (!want || want.length < 6) {
    return res.status(400).json({ error: 'Provide a valid phone number (at least 6 digits)' });
  }
  const matched = [...rides.values()].filter((r) => {
    if (!r.customerPhone) return false;
    return normalizePhoneDigits(r.customerPhone) === want;
  });
  matched.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(matched);
});

/** Rider: confirmed bookings whose pickup is within `radiusKm` of lat/lng. */
app.get('/api/rides/nearby', (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusRaw = Number(req.query.radiusKm);
  const radiusKm = Number.isFinite(radiusRaw) && radiusRaw > 0 ? Math.min(radiusRaw, 200) : 15;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Query parameters lat and lng are required' });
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
  res.json(nearby);
});

app.get('/api/riders', (_req: Request, res: Response) => {
  res.json([...riderPool.values()]);
});

/** New driver application (waits for dashboard approval). */
app.post('/api/riders/register', (req: Request, res: Response) => {
  try {
    const { name, phone, vehicle, licensePlate } = req.body as Record<string, unknown>;
    const n = typeof name === 'string' ? name.trim() : '';
    const p = typeof phone === 'string' ? phone.trim() : '';
    const v = typeof vehicle === 'string' ? vehicle.trim() : '';
    const lp = typeof licensePlate === 'string' ? licensePlate.trim() : '';
    if (!n || !p || !v || !lp) {
      return res.status(400).json({ error: 'name, phone, vehicle, and license plate are required' });
    }
    const digits = normalizePhoneDigits(p);
    if (digits.length < 6) {
      return res.status(400).json({ error: 'Phone must have at least 6 digits' });
    }
    if (phoneDigitsInRiderPool(digits)) {
      return res.status(400).json({ error: 'This phone number is already registered as a driver' });
    }
    if (findPendingRegistrationByPhoneDigits(digits)) {
      return res.status(400).json({
        error: 'An application with this phone number is already pending approval',
      });
    }
    const id = `reg-${nanoid(10)}`;
    const now = new Date().toISOString();
    const rec: RiderRegistrationRecord = {
      id,
      name: n,
      phone: p,
      vehicle: v,
      licensePlate: lp,
      createdAt: now,
    };
    riderRegistrationsPending.set(id, rec);
    res.status(201).json(rec);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'Registration failed' });
  }
});

app.get('/api/riders/registrations/pending', (_req: Request, res: Response) => {
  const list = [...riderRegistrationsPending.values()].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  res.json(list);
});

app.post('/api/riders/registrations/:id/approve', (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const reg = riderRegistrationsPending.get(id);
    if (!reg) return res.status(404).json({ error: 'Application not found' });
    const digits = normalizePhoneDigits(reg.phone);
    if (phoneDigitsInRiderPool(digits)) {
      riderRegistrationsPending.delete(id);
      return res.status(409).json({ error: 'This phone is already in the driver pool' });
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
    res.json({ ok: true, rider: riderToDriverJson(rider) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'Approve failed' });
  }
});

app.post('/api/riders/registrations/:id/reject', (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!riderRegistrationsPending.has(id)) {
      return res.status(404).json({ error: 'Application not found' });
    }
    riderRegistrationsPending.delete(id);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'Reject failed' });
  }
});

/** Request OTP — rider phone must match a seeded demo driver; customer accepts any 6+ digit number. */
app.post('/api/otp/send', async (req: Request, res: Response) => {
  try {
    const { phone, purpose } = req.body as { phone?: string; purpose?: OtpPurpose };
    if (purpose !== 'rider' && purpose !== 'customer') {
      return res.status(400).json({ error: 'purpose must be "rider" or "customer"' });
    }
    const raw = typeof phone === 'string' ? phone.trim() : '';
    const digits = normalizePhoneDigits(raw);
    if (!digits || digits.length < 6) {
      return res.status(400).json({ error: 'Enter a valid phone number (at least 6 digits)' });
    }
    if (purpose === 'rider') {
      if (findPendingRegistrationByPhoneDigits(digits)) {
        return res.status(400).json({
          error:
            'Your driver application is still pending approval. Ask the company to confirm it on the dashboard, then try signing in again.',
        });
      }
      const rider = findRiderByPhoneDigits(digits);
      if (!rider) {
        return res.status(400).json({
          error:
            'No driver account for this number. Submit a registration from the Rider page or use an approved phone.',
        });
      }
    }
    const code = randomSixDigitOtp();
    const expiresAt = Date.now() + OTP_TTL_MS;
    otpCodes.set(otpStoreKey(purpose, digits), { code, expiresAt });
    console.log(
      `[OTP] purpose=${purpose} digits=${digits} code=${code} (expires in ${OTP_TTL_MS / 1000}s)`
    );

    const toE164 = toE164ForSms(raw);
    if (isTwilioConfigured()) {
      try {
        await sendOtpSms(toE164, code, purpose);
        console.log(`[Twilio] SMS sent to ${toE164}`);
      } catch (twilioErr) {
        console.error('[Twilio] SMS failed:', twilioErr);
        otpCodes.delete(otpStoreKey(purpose, digits));
        const msg =
          twilioErr && typeof twilioErr === 'object' && 'message' in twilioErr
            ? String((twilioErr as { message: string }).message)
            : 'SMS could not be sent';
        return res.status(502).json({ error: `SMS failed: ${msg}` });
      }
    }

    const body: {
      ok: boolean;
      expiresInSeconds: number;
      devOtp?: string;
      demoHint?: string;
    } = {
      ok: true,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      demoHint: otpDemoHint(),
    };
    if (SHOW_OTP_IN_RESPONSE) {
      body.devOtp = code;
    }
    res.json(body);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'OTP send failed' });
  }
});

app.post('/api/otp/verify', (req: Request, res: Response) => {
  try {
    const { phone, purpose, code } = req.body as {
      phone?: string;
      purpose?: OtpPurpose;
      code?: string;
    };
    if (purpose !== 'rider' && purpose !== 'customer') {
      return res.status(400).json({ error: 'purpose must be "rider" or "customer"' });
    }
    const raw = typeof phone === 'string' ? phone.trim() : '';
    const digits = normalizePhoneDigits(raw);
    const codeStr = typeof code === 'string' ? code.trim() : '';
    if (!digits || digits.length < 6) {
      return res.status(400).json({ error: 'Enter a valid phone number' });
    }
    if (!/^\d{6}$/.test(codeStr)) {
      return res.status(400).json({ error: 'Enter the 6-digit code' });
    }
    const key = otpStoreKey(purpose, digits);
    const entry = otpCodes.get(key);
    if (!entry || entry.code !== codeStr) {
      return res.status(400).json({ error: 'Invalid or expired code' });
    }
    if (Date.now() > entry.expiresAt) {
      otpCodes.delete(key);
      return res.status(400).json({ error: 'Invalid or expired code' });
    }
    otpCodes.delete(key);
    if (purpose === 'rider') {
      const rider = findRiderByPhoneDigits(digits);
      if (!rider) {
        return res.status(400).json({ error: 'Rider not found' });
      }
      res.json({ ok: true, rider: riderToDriverJson(rider) });
      return;
    }
    res.json({ ok: true, verifiedPhone: raw || digits });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'OTP verify failed' });
  }
});

function touchRide(ride: RideRecord) {
  ride.updatedAt = new Date().toISOString();
  rides.set(ride.id, ride);
}

app.get('/api/rides/:id', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  res.json(ride);
});

app.post('/api/rides/:id/cancel', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  if (ride.status === 'completed' || ride.status === 'cancelled') {
    return res.status(400).json({ error: 'Ride cannot be cancelled in this state' });
  }
  ride.status = 'cancelled';
  touchRide(ride);
  res.json(ride);
});

function readRiderId(req: Request): string | null {
  const body = req.body as { riderId?: string };
  const id = typeof body?.riderId === 'string' ? body.riderId.trim() : '';
  return id || null;
}

app.post('/api/rides/:id/claim', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  const riderId = readRiderId(req);
  if (!riderId) return res.status(400).json({ error: 'riderId required' });
  const rider = riderPool.get(riderId);
  if (!rider) return res.status(400).json({ error: 'Unknown rider' });
  if (ride.status !== 'confirmed') {
    return res.status(400).json({ error: 'Ride is not available to claim' });
  }
  ride.driverId = rider.id;
  ride.driverName = rider.name;
  ride.vehiclePlate = rider.licensePlate;
  ride.vehicleModel = rider.vehicle;
  ride.driverPhone = rider.phone;
  ride.status = 'driver_assigned';
  touchRide(ride);
  res.json(ride);
});

app.post('/api/rides/:id/assign', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  const riderId = readRiderId(req);
  if (!riderId) return res.status(400).json({ error: 'riderId required' });
  const rider = riderPool.get(riderId);
  if (!rider) return res.status(400).json({ error: 'Unknown rider' });
  if (ride.status !== 'confirmed') {
    return res.status(400).json({ error: 'Can only assign rides that are waiting for a rider' });
  }
  ride.driverId = rider.id;
  ride.driverName = rider.name;
  ride.vehiclePlate = rider.licensePlate;
  ride.vehicleModel = rider.vehicle;
  ride.driverPhone = rider.phone;
  ride.status = 'driver_assigned';
  touchRide(ride);
  res.json(ride);
});

app.post('/api/rides/:id/start', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  const riderId = readRiderId(req);
  if (!riderId) return res.status(400).json({ error: 'riderId required' });
  if (ride.driverId !== riderId) {
    return res.status(403).json({ error: 'This ride is assigned to another rider' });
  }
  if (ride.status !== 'driver_assigned' && ride.status !== 'en_route_pickup') {
    return res
      .status(400)
      .json({ error: 'Start pickup only when assigned or already heading to pickup' });
  }
  ride.status = 'in_progress';
  touchRide(ride);
  res.json(ride);
});

app.post('/api/rides/:id/en-route', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  const riderId = readRiderId(req);
  if (!riderId) return res.status(400).json({ error: 'riderId required' });
  if (ride.driverId !== riderId) {
    return res.status(403).json({ error: 'This ride is assigned to another rider' });
  }
  if (ride.status !== 'driver_assigned') {
    return res.status(400).json({ error: 'Mark en route only while assigned and before pickup' });
  }
  ride.status = 'en_route_pickup';
  touchRide(ride);
  res.json(ride);
});

app.post('/api/rides/:id/rider-location', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  const riderId = readRiderId(req);
  const { latitude, longitude } = req.body as { latitude?: number; longitude?: number };
  if (!riderId) return res.status(400).json({ error: 'riderId required' });
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return res.status(400).json({ error: 'latitude and longitude required' });
  }
  if (ride.driverId !== riderId) {
    return res.status(403).json({ error: 'This ride is assigned to another rider' });
  }
  const ok =
    ride.status === 'driver_assigned' ||
    ride.status === 'en_route_pickup' ||
    ride.status === 'in_progress';
  if (!ok) {
    return res.status(400).json({ error: 'Location updates only while assigned or on trip' });
  }
  ride.driverLatitude = latitude;
  ride.driverLongitude = longitude;
  touchRide(ride);
  res.json(ride);
});

app.post('/api/rides/:id/complete', (req: Request, res: Response) => {
  const ride = rides.get(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Not found' });
  const riderId = readRiderId(req);
  if (!riderId) return res.status(400).json({ error: 'riderId required' });
  if (ride.driverId !== riderId) {
    return res.status(403).json({ error: 'This ride is assigned to another rider' });
  }
  if (ride.status !== 'in_progress') {
    return res.status(400).json({ error: 'Complete only works while the journey is in progress' });
  }
  ride.status = 'completed';
  ride.finalFare = ride.estimatedFare;
  ride.currency = 'USD';
  touchRide(ride);
  res.json(ride);
});

app.listen(PORT, () => {
  console.log(`Taxi API listening on http://localhost:${PORT}`);
  if (!MAPBOX_TOKEN) {
    console.warn('Warning: MAPBOX_ACCESS_TOKEN is not set. Geocoding and rides will fail.');
  }
  if (isTwilioConfigured()) {
    console.log(
      `[Twilio] SMS enabled (${TWILIO_MESSAGING_SERVICE_SID ? 'Messaging Service' : `from ${TWILIO_PHONE_NUMBER}`})`
    );
  } else {
    console.log('[Twilio] SMS disabled — set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER or TWILIO_MESSAGING_SERVICE_SID');
  }
});
