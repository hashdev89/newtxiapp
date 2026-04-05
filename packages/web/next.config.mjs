import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const webNodeModules = path.join(__dirname, 'node_modules');
const rootNodeModules = path.join(repoRoot, 'node_modules');
const muiIconsDir = path.join(webNodeModules, '@mui/icons-material');
const muiMaterialDir = path.join(webNodeModules, '@mui/material');
const taxiServerEntry = path.resolve(__dirname, '../taxi-server/src/index.ts');
const taxiSharedEntry = path.resolve(__dirname, '../shared/src/index.ts');

for (const [label, file] of [
  ['@taxi/server', taxiServerEntry],
  ['@taxi/shared', taxiSharedEntry],
]) {
  if (!fs.existsSync(file)) {
    console.warn(`[next.config] ${label} → missing file: ${file}`);
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  /** Disable ESLint during build to avoid dependency resolution issues on Vercel. */
  eslint: {
    ignoreDuringBuilds: true,
  },
  /**
   * Monorepo root (taxiwebsite). Without this, Next picks a parent folder if it finds
   * another package-lock.json (e.g. mywork/) and fails to resolve hoisted deps like MUI.
   */
  outputFileTracingRoot: repoRoot,
  /** Monorepo: ensure MUI packages resolve and transpile from this workspace. */
  transpilePackages: [
    '@mui/material',
    '@mui/icons-material',
    '@mui/system',
    '@mui/x-date-pickers',
  ],
  /** Allow bundling from `../shared` and `../taxi-server` (outside `packages/web`). */
  experimental: {
    externalDir: true,
    /** Tree-shake MUI barrel imports — much smaller dev compile and client bundles. */
    optimizePackageImports: [
      '@mui/material',
      '@mui/icons-material',
      '@mui/x-date-pickers',
    ],
  },
  turbopack: {
    resolveAlias: {
      '@taxi/server': taxiServerEntry,
      '@taxi/shared': taxiSharedEntry,
      ...(fs.existsSync(muiIconsDir) ? { '@mui/icons-material': muiIconsDir } : {}),
      ...(fs.existsSync(muiMaterialDir) ? { '@mui/material': muiMaterialDir } : {}),
    },
  },
  webpack: (config) => {
    const prev = config.resolve.alias;
    const base = prev && typeof prev === 'object' && !Array.isArray(prev) ? prev : {};
    config.resolve.alias = {
      ...base,
      '@taxi/server': taxiServerEntry,
      '@taxi/shared': taxiSharedEntry,
      ...(fs.existsSync(muiIconsDir) ? { '@mui/icons-material': muiIconsDir } : {}),
      ...(fs.existsSync(muiMaterialDir) ? { '@mui/material': muiMaterialDir } : {}),
    };
    /** Prefer this app’s node_modules, then monorepo root (npm may hoist to either). */
    const modules = config.resolve.modules ?? [];
    config.resolve.modules = [
      webNodeModules,
      rootNodeModules,
      ...modules.filter(
        (m) => m !== webNodeModules && m !== rootNodeModules && m !== 'node_modules',
      ),
      'node_modules',
    ];
    return config;
  },
};

export default nextConfig;
