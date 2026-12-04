import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Inter, Noto_Sans_Arabic, Plus_Jakarta_Sans } from 'next/font/google'
import { LocaleProvider } from '@/components/i18n/locale-provider'
import { getDirection } from '@/lib/i18n'
import { getLocale, getPreferredLocale } from '@/lib/i18n-server'
import { AppProvider } from '@/lib/store'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta' })
const arabic = Noto_Sans_Arabic({ subsets: ['arabic'], variable: '--font-arabic', weight: ['400', '500', '600', '700', '800'] })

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

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [locale, preferred] = await Promise.all([getLocale(), getPreferredLocale()])
  const dir = getDirection(locale)
  return (
    <html lang={locale} dir={dir} className={`${inter.variable} ${jakarta.variable} ${arabic.variable} bg-background`}>
      <body className="antialiased">
        <LocaleProvider preferred={preferred}>
          <AppProvider>
            <TooltipProvider>{children}</TooltipProvider>
            <Toaster richColors position={dir === 'rtl' ? 'top-left' : 'top-right'} dir={dir} />
          </AppProvider>
        </LocaleProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
