import type { Metadata, Viewport } from 'next'
import { Inter, Plus_Jakarta_Sans } from 'next/font/google'
import { Shell } from '@/components/shell'
import { DashboardProvider } from '@/lib/data'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta' })

export const metadata: Metadata = {
  title: { default: 'Tableau de bord', template: '%s · Tableau de bord R6' },
  description: 'Pilotage des manifestations scientifiques de l’Université Badji Mokhtar – Annaba.',
  icons: { icon: '/dashboard/images/logo-ubma.png' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#006633', colorScheme: 'light' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${inter.variable} ${jakarta.variable} bg-background`}>
      <body className="antialiased">
        <DashboardProvider>
          <Shell>{children}</Shell>
        </DashboardProvider>
      </body>
    </html>
  )
}
