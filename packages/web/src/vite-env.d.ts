/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MAPBOX_TOKEN: string;
  /** Optional; defaults to your Studio 3D style in `BookingMap.tsx` */
  readonly VITE_MAPBOX_STYLE_URL?: string;
  readonly VITE_API_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
