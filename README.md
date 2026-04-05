# TaxiGo – Taxi Website & Mobile App

Monorepo: **Next.js web** (App Router + `/api` Route Handlers), **Expo mobile**, **Mapbox**, **`@taxi/shared`** (client types + `taxiApi`), **`@taxi/server`** (geocode, rides, in-memory OTP for dev).

## Architecture

```
taxiwebsite/
├── packages/
│   ├── shared/      # Types, taxiApi, theme tokens
│   ├── taxi-server/ # Server logic used by Next `app/api/[[...path]]`
│   ├── web/         # Next.js + MUI + Mapbox GL
│   └── mobile/      # Expo + React Native Paper + maps
└── package.json
```

## Prerequisites

- **Node.js** 18+
- **Mapbox** — `NEXT_PUBLIC_MAPBOX_TOKEN` (`pk…`) for the map; **`MAPBOX_ACCESS_TOKEN`** on the server (same `pk` in dev is fine; never use `sk` in `NEXT_PUBLIC_*`).

## Setup

### 1. Install

```bash
npm install
```

### 2. Environment

**Web** — copy `packages/web/.env.example` → `packages/web/.env.local`:

```env
NEXT_PUBLIC_MAPBOX_TOKEN=pk.your_token
NEXT_PUBLIC_API_URL=
MAPBOX_ACCESS_TOKEN=pk.your_token
```

Geocode, directions, and rides run in **Next** (`app/api/[[...path]]`). One command: **`npm run dev`**.

**Mobile** — `packages/mobile/.env`:

```env
EXPO_PUBLIC_API_URL=https://your-deployment.vercel.app
```

Use your **Vercel URL**, or `http://YOUR_LAN_IP:3000` while testing against local Next, or `http://10.0.2.2:3000` on the Android emulator.

### 3. Run web

```bash
npm run dev
```

Next listens on **`0.0.0.0`** in dev — use the **Network** URL from the terminal for phones on the same Wi‑Fi.

**Mobile** (separate terminal):

```bash
npm run dev:mobile
```

Web: [http://localhost:3000](http://localhost:3000)

### Deploy on Vercel

Connect the **Git repo root** (`taxiwebsite/`). You do **not** upload folders by hand—Vercel clones the repo.

| Setting | Value |
|--------|--------|
| **Root Directory** | `packages/web` |
| **Framework** | Next.js (auto from `vercel.json`) |
| **Install Command** | `cd ../.. && npm install` (already in `packages/web/vercel.json`) |
| **Build Command** | `cd ../.. && npm run build:shared && cd packages/web && npm run build` (already in `vercel.json`) |

**Environment variables** (Project → Settings → Environment Variables):

- **`NEXT_PUBLIC_MAPBOX_TOKEN`** — public Mapbox `pk…` token (required for the map).
- **`MAPBOX_ACCESS_TOKEN`** — server `sk…` or `pk…` for geocode/directions API routes.
- **`NEXT_PUBLIC_MAPBOX_STYLE_URL`** — optional; custom Mapbox style URL.
- **`NEXT_PUBLIC_API_URL`** — leave **empty** so the app calls same-origin `/api/*`.
- **`SHOW_OTP_IN_RESPONSE=1`** — optional **demo only**: OTP is returned in JSON and the booking/rider forms **prefill the 6-digit field**. **Do not set this in production** (anyone could read OTPs from the network tab).

See `packages/web/.env.example` for a template.

**Serverless:** ride/OTP state is **in-memory** — not durable across cold starts; add a database for production.

**Rendering:** App Router server-renders the shell + metadata; book/map/dashboard are client components.

## Scripts

| Command | Description |
|--------|-------------|
| `npm run dev` | Build `@taxi/shared` + Next (includes `/api`) |
| `npm run dev:web` | Same as `dev` |
| `npm run dev:mobile` | Expo |
| `npm run build` | Shared + production Next build |
| `npm run build:shared` | Build `@taxi/shared` |
| `npm run lint` | Lint web |
| `npm run clean` | Remove `node_modules`, `dist`, `.next` |

## HTTP API (via Next)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Liveness + Mapbox configured |
| GET | `/api/geocode?q=` | Forward geocode |
| GET | `/api/reverse?lng=&lat=` | Reverse geocode |
| POST | `/api/fare-estimate` | Route + fare band |
| POST | `/api/rides` | Create ride |
| GET | `/api/rides/:id` | Get ride |
| POST | `/api/rides/:id/cancel` | Cancel ride |

Search is tuned for **Sri Lanka** (`country=lk`, bbox, proximity). Fare model is a simple demo formula.

### Next integration

- **`taxiApi`** in `@taxi/shared` calls `/api/...`.
- Implemented by **`packages/web/src/app/api/[[...path]]/route.ts`** → **`handleTaxiApiRequest`** in `@taxi/server`.
- **`/health`** → **`packages/web/src/app/health/route.ts`**.

## Maps

- **Web:** Mapbox GL (`react-map-gl`).
- **Mobile:** `react-native-maps` + route geometry from the same HTTP API.

## Shared client

`setTaxiApiBaseUrl()` runs in **`packages/web/src/app/providers.tsx`** (web) and mobile **`app/_layout.tsx`**.
