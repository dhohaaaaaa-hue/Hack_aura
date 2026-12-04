export type Locale = 'fr' | 'ar' | 'en'

export const locales: { code: Locale; label: string; dir: 'ltr' | 'rtl'; available: boolean }[] = [
  { code: 'fr', label: 'Français', dir: 'ltr', available: true },
  { code: 'ar', label: 'العربية', dir: 'rtl', available: false },
  { code: 'en', label: 'English', dir: 'ltr', available: false },
]

export const dictionaries = {
  fr: {
    platformName: 'Plateforme de Gestion des Manifestations Scientifiques',
    universityName: 'Université Badji Mokhtar – Annaba',
    login: 'Se connecter',
    discover: 'Découvrir les manifestations',
    propose: 'Soumettre une proposition',
  },
  ar: {
    platformName: 'منصة تسيير التظاهرات العلمية',
    universityName: 'جامعة باجي مختار – عنابة',
    login: 'تسجيل الدخول',
    discover: 'اكتشف التظاهرات',
    propose: 'تقديم مقترح',
  },
  en: {
    platformName: 'Scientific Events Management Platform',
    universityName: 'Badji Mokhtar University – Annaba',
    login: 'Sign in',
    discover: 'Discover events',
    propose: 'Submit a proposal',
  },
} satisfies Record<Locale, Record<string, string>>

export function getDirection(locale: Locale) {
  return locales.find((l) => l.code === locale)?.dir ?? 'ltr'
}
