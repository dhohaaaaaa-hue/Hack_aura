import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'R6 — Manifestations scientifiques', template: '%s · R6 Manifestations scientifiques' },
  description: 'Proposition, validation, appel à communications, inscriptions, badges et attestations des manifestations scientifiques de l’université.',
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b4b5c' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh bg-white font-sans antialiased">
        <a href="#contenu" className="skip-link">
          Aller au contenu
        </a>
        {children}
      </body>
    </html>
  )
}
