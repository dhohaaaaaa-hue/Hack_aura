import 'server-only'
import { cookies, headers } from 'next/headers'
import { isLocale, isTranslatedPath, LOCALE_COOKIE, messages, type Locale } from './i18n'

/** Langue choisie par le visiteur (cookie), lue côté serveur pour un rendu sans clignotement. */
export async function getPreferredLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value
  return isLocale(v) ? v : 'fr'
}

/** Langue effective de la page demandée : celle du visiteur sur les pages publiques, le français ailleurs. */
export async function getLocale(): Promise<Locale> {
  const path = (await headers()).get('x-r6-path')
  return isTranslatedPath(path) ? getPreferredLocale() : 'fr'
}

export async function getMessages() {
  const locale = await getLocale()
  return { locale, t: messages[locale] }
}
