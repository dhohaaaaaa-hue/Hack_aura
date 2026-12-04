import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Inter, Plus_Jakarta_Sans } from 'next/font/google'
import { AppProvider } from '@/lib/store'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta' })

export const metadata: Metadata = {
  title: {
    default: 'Manifestations Scientifiques – Université Badji Mokhtar Annaba',
    template: '%s · UBMA Manifestations Scientifiques',
  },
  description:
    'Plateforme de gestion des manifestations scientifiques de l’Université Badji Mokhtar – Annaba : conférences, séminaires, workshops, journées d’étude, soumissions et évaluations.',
  generator: 'v0.app',
  icons: { icon: '/images/logo-ubma.png' },
}

export const viewport: Viewport = {
  themeColor: '#006633',
  colorScheme: 'light',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" dir="ltr" className={`${inter.variable} ${jakarta.variable} bg-background`}>
      <body className="antialiased">
        <AppProvider>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster richColors position="top-right" />
        </AppProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
