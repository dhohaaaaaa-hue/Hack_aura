import Link from 'next/link'
import { T, type Lang } from '@/lib/public'

export function LangSwitch({ lang, path }: { lang: Lang; path: string }) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-line p-0.5 text-xs font-semibold" role="group" aria-label="Langue / Language / اللغة">
      {(['fr', 'en', 'ar'] as const).map((l) => (
        <Link key={l} href={l === 'fr' ? path : `${path}?lang=${l}`} hrefLang={l} aria-current={l === lang ? 'true' : undefined} className={l === lang ? 'rounded-md bg-brand-700 px-2 py-1 text-white' : 'rounded-md px-2 py-1 text-ink hover:bg-surface'}>
          {l === 'ar' ? 'ع' : l.toUpperCase()}
        </Link>
      ))}
    </div>
  )
}

export function SiteHeader({ lang = 'fr', path }: { lang?: Lang; path?: string }) {
  const t = T[lang]
  const q = lang === 'fr' ? '' : `?lang=${lang}`
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href={`/${q}`} className="flex items-center gap-2 font-bold text-brand-800">
          <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-brand-700 text-sm text-white">
            R6
          </span>
          <span className="leading-tight">
            {t.heroTitle}
            <span className="block text-xs font-medium text-muted">{lang === 'ar' ? 'جامعة باجي مختار – عنابة' : 'Université Badji Mokhtar – Annaba'}</span>
          </span>
        </Link>
        <nav aria-label="Navigation principale" className="flex items-center gap-1 text-sm font-medium">
          <Link href={`/verification${q}`} className="hidden rounded-lg px-3 py-2 text-ink hover:bg-surface sm:inline-block">
            {t.verify}
          </Link>
          {path && <LangSwitch lang={lang} path={path} />}
          <Link href="/espace" className="rounded-lg bg-brand-700 px-3 py-2 text-white hover:bg-brand-800">
            {lang === 'en' ? 'My space' : lang === 'ar' ? 'فضائي' : 'Mon espace'}
          </Link>
        </nav>
      </div>
    </header>
  )
}
