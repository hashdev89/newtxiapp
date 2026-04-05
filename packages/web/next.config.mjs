import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const taxiServerEntry = path.resolve(__dirname, '../taxi-server/src/index.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  /** Monorepo source package (not precompiled to dist in dev). */
  transpilePackages: ['@taxi/shared'],
  turbopack: {
    resolveAlias: {
      '@taxi/server': taxiServerEntry,
    },
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@taxi/server': taxiServerEntry,
    };
    return config;
  },
};

export default nextConfig;
