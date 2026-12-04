import { securityHeaders } from './security-headers.mjs'

/** @type {import('next').NextConfig} */
const dashboardUrl = (process.env.DASHBOARD_URL ?? 'http://localhost:3001').replace(/\/$/, '')
const backendUrl = (process.env.BACKEND_URL ?? 'http://localhost:4000').replace(/\/$/, '')

const nextConfig = {
  typescript: {
    // Le typage est vérifié par `pnpm typecheck` (tsc --noEmit) dans la CI et avant chaque build.
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  output: 'standalone',
  poweredByHeader: false,
  // Le navigateur ne parle qu'à l'origine du frontend : /api est relayé vers le backend (cookie de session same-site).
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  async rewrites() {
    // /dashboard : tableau de bord de pilotage (application Next.js séparée, basePath /dashboard),
    // servi sur la même origine pour partager le cookie de session et l'API.
    return [
      { source: '/api/:path*', destination: `${backendUrl}/api/:path*` },
      { source: '/dashboard', destination: `${dashboardUrl}/dashboard` },
      { source: '/dashboard/:path*', destination: `${dashboardUrl}/dashboard/:path*` },
    ]
  },
}

export default nextConfig
