import { securityHeaders } from './security-headers.mjs'

/** @type {import('next').NextConfig} */
if (process.env.VERCEL && !process.env.BACKEND_URL) throw new Error('Vercel : définissez la variable BACKEND_URL (adresse du projet Vercel de l’API, ex. https://r6-api.vercel.app)')
if (process.env.VERCEL && !process.env.DASHBOARD_URL) throw new Error('Vercel : définissez la variable DASHBOARD_URL (adresse du projet Vercel du tableau de bord, ex. https://r6-dashboard.vercel.app)')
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
  // Vercel limite le corps des requêtes à 4,5 Mo : fichiers de 4 Mo au plus (sauf réglage explicite).
  env: { NEXT_PUBLIC_MAX_UPLOAD_MB: process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? (process.env.VERCEL ? '4' : '10') },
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
