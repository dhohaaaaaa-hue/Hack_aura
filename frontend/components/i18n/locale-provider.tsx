'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  formatDateL,
  formatDateRangeL,
  formatMoneyL,
  formatNumberL,
  getDirection,
  isTranslatedPath,
  LOCALE_COOKIE,
  messages,
  type Locale,
  type Messages,
} from '@/lib/i18n'

type LocaleContext = {
  locale: Locale
  dir: 'ltr' | 'rtl'
  t: Messages
  setLocale: (l: Locale) => void
  date: (iso: string | null | undefined, opts?: Intl.DateTimeFormatOptions) => string
  range: (start: string, end?: string) => string
  money: (n: number) => string
  number: (n: number) => string
}

const Ctx = createContext<LocaleContext | null>(null)

export function LocaleProvider({ preferred: initial, children }: { preferred: Locale; children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [preferred, setPreferred] = useState(initial)
  // Les pages publiques suivent le choix du visiteur ; l'espace de travail reste en français.
  const locale: Locale = isTranslatedPath(pathname) ? preferred : 'fr'

  // La mise en page racine n'est pas re-rendue lors d'une navigation côté client : on synchronise <html>.
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = getDirection(locale)
  }, [locale])

  const setLocale = useCallback(
    (l: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`
      setPreferred(l)
      router.refresh()
    },
    [router],
  )
  const value = useMemo<LocaleContext>(
    () => ({
      locale,
      dir: getDirection(locale),
      t: messages[locale],
      setLocale,
      date: (iso, opts) => formatDateL(locale, iso, opts),
      range: (s, e) => formatDateRangeL(locale, s, e),
      money: (n) => formatMoneyL(locale, n),
      number: (n) => formatNumberL(locale, n),
    }),
    [locale, setLocale],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLocale() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLocale doit être utilisé sous LocaleProvider')
  return v
}
