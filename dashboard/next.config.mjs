import { securityHeaders } from './security-headers.mjs'

/** @type {import('next').NextConfig} */
if (process.env.VERCEL && !process.env.BACKEND_URL) throw new Error('Vercel : définissez la variable BACKEND_URL (adresse du projet Vercel de l’API, ex. https://r6-api.vercel.app)')
const backendUrl = (process.env.BACKEND_URL ?? 'http://localhost:4000').replace(/\/$/, '')

/**
 * Tableau de bord de pilotage : application Next.js distincte, servie sous /dashboard.
 * En production, le site principal relaie /dashboard vers cette application : même origine,
 * donc même cookie de session httpOnly et même API (/api), sans aucun secret côté navigateur.
 */
const nextConfig = {
  basePath: '/dashboard',
  output: 'standalone',
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  async rewrites() {
    // Accès direct (port 3001) : /api reste à la racine de l'origine, hors basePath.
    return [{ source: '/api/:path*', destination: `${backendUrl}/api/:path*`, basePath: false }]
  },
}

export default nextConfig
