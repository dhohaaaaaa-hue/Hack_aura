/** @type {import('next').NextConfig} */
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
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${backendUrl}/api/:path*` }]
  },
}

export default nextConfig
