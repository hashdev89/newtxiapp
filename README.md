# TaxiGo – Taxi Website & Mobile App

Monorepo: **React (Vite) web**, **Expo mobile**, **Express API**, **Mapbox** (geocoding + directions), shared **@taxi/shared** package.

## Architecture

```
taxiwebsite/
├── packages/
│   ├── shared/   # Types, taxiApi, theme tokens
│   ├── api/      # Express: geocode, rides, riders, journey actions (in-memory demo)
│   ├── web/      # MUI + Mapbox GL (react-map-gl)
│   └── mobile/   # React Native Paper + maps + frosted header (expo-blur)
└── package.json
```

## Prerequisites

- **Node.js** 18+
- **Mapbox account** → create a **public token** (same `pk...` works for map + server calls in dev; restrict by URL in production)

## Setup

### 1. Install

```bash
npm install
```

### 2. Environment

Copy examples and fill tokens:

- **API (server)** — `packages/api/.env` (from `packages/api/.env.example`):

  ```env
  PORT=4000
  MAPBOX_ACCESS_TOKEN=pk.your_token
  ```

- **Web** — `packages/web/.env` (from `packages/web/.env.example`):

  ```env
  VITE_MAPBOX_TOKEN=pk.your_token
  VITE_API_URL=
  ```

  Leave `VITE_API_URL` empty so the Vite dev server **proxies** `/api` → `http://localhost:4000`.

- **Mobile** — `packages/mobile/.env`:

  ```env
  EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:4000
  ```

  Use your computer’s Wi‑Fi IP (not `localhost`) so a physical phone can reach the API.  
  **Android emulator** default in code is `http://10.0.2.2:4000` when `EXPO_PUBLIC_API_URL` is unset.

### 3. Run (three terminals)

```bash
# Terminal 1 — API
npm run dev:api

# Terminal 2 — shared lib (or run once: npm run build:shared)
npm run build:shared

# Terminal 3 — web
npm run dev:web
```

#### Access from another device on the same network (phone / tablet / PC)

The web dev server is configured with **`host: true`**, so Vite listens on your LAN — not only `localhost`.

1. Start the API **and** the web app (as above).
2. In the terminal where Vite runs, look for a line like **`Network: http://192.168.x.x:3000/`** (your machine’s Wi‑Fi IP).
3. On your phone (same Wi‑Fi), open that **Network** URL in the browser.

**Notes**

- **`/api` still works** from the phone: the browser calls `http://<your-ip>:3000/api/...` and Vite **proxies** to `http://localhost:4000` on your computer (no need to change `VITE_API_URL`).
- If the page doesn’t load, allow **incoming connections** for Node on **port 3000** (and **4000** if you hit the API directly) in your OS firewall.
- **Geolocation** on a phone over plain `http://192.168…` may **not** work in all browsers (see `packages/web/.env.example`). Use **HTTPS** (e.g. ngrok, Cloudflare Tunnel) or test on `http://localhost` on the same machine.

Mobile (another terminal):

```bash
npm run dev:mobile
```

Web: [http://localhost:3000](http://localhost:3000) · **Book** (`/book`): Pickup → Dropoff → Review + **toast on confirm** · **Rider** (`/rider`): claim jobs, start journey, complete · **Dashboard** (`/dashboard`): company view of rides & customers (demo data resets when API restarts).

## Scripts

| Command | Description |
|--------|-------------|
| `npm run dev:api` | Express API (tsx watch) |
| `npm run dev:web` | Build shared + Vite web |
| `npm run dev:mobile` | Expo |
| `npm run build:shared` | Build `@taxi/shared` |
| `npm run build:web` | Production web build |
| `npm run build:api` | Compile API with `tsc` |

## API (real backend)

### Sri Lanka search & map defaults

- Geocoding is **restricted to Sri Lanka** (`country=lk`), biased with a **bbox** over the island and **proximity** near Colombo, with feature types: **address, POI, place, locality, neighborhood, district, region, postcode** (up to **10** results per query).
- Accuracy depends on **Mapbox + OpenStreetMap** coverage; some rural roads or new developments may be missing until mapped.
- Web map **starts zoomed to Sri Lanka**; mobile map uses the same default region.
- **Tap / click to pin**: Web uses Mapbox’s native `click` handler (more reliable than React’s `onClick` on the map). Mobile uses **uncontrolled** `MapView` (`initialRegion` + `animateToRegion`) so taps aren’t swallowed by a controlled `region` prop inside `ScrollView`.
- **Current location**: Web — “my location” icon on the map (browser geolocation; **HTTPS** or `localhost` required). Mobile — **My location** button + `expo-location` + blue **user** dot on the map after permission.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Liveness + Mapbox configured flag |
| GET | `/api/geocode?q=` | Forward geocode (Mapbox) |
| GET | `/api/reverse?lng=&lat=` | Reverse geocode (exact pin → address) |
| POST | `/api/fare-estimate` | Route + distance/duration + fare band |
| POST | `/api/rides` | Create ride (in-memory store) |
| GET | `/api/rides/:id` | Get ride |
| POST | `/api/rides/:id/cancel` | Cancel ride |

Fare is a **simple formula** (base + per km + per minute × ride type). Replace with your pricing model.

## Maps

- **Web**: Mapbox GL (`react-map-gl`) — dark style, pickup/dropoff markers, route polyline from API.
- **Mobile**: `react-native-maps` (Apple / Google basemap) + **same route** from your API (Mapbox Directions on the server). For production Android you may need a **Google Maps API key** in `app.json` if the map is blank.

## UI details

- **Web nav**: Frosted **glass** app bar (`backdrop-filter` + translucent background).
- **Mobile nav**: **Transparent header** + `expo-blur` + light overlay so scrolled content shows through with blur (Android gets a stronger dim for readability).

## Shared client

`setTaxiApiBaseUrl()` is called from **web** (`main.tsx`) and **mobile** (`app/_layout.tsx`).  
`taxiApi.geocode`, `getFareEstimate`, `createRide` live in `@taxi/shared`.
