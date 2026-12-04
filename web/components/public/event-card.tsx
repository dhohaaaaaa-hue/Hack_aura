import { CalendarDays, MapPin } from 'lucide-react'
import Link from 'next/link'
import { fmtDate, T, type Lang, type PublicEvent } from '@/lib/public'

export function EventCard({ ev, lang }: { ev: PublicEvent; lang: Lang }) {
  const t = T[lang]
  const title = lang === 'en' && ev.titleEn ? ev.titleEn : ev.title
  return (
    <Link href={`/evenements/${ev.slug}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="group flex flex-col rounded-2xl border border-line bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-600 hover:shadow-md">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">{ev.typeLabel}</span>
        {ev.cfp.open && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">{t.cfpOpen}</span>}
      </div>
      <h3 className="mt-3 text-lg font-semibold leading-snug text-ink group-hover:text-brand-700">{title}</h3>
      <p className="mt-3 flex items-center gap-2 text-sm text-muted">
        <CalendarDays className="size-4 shrink-0" aria-hidden />
        {fmtDate(ev.startDate, lang)}
        {ev.endDate !== ev.startDate && ` – ${fmtDate(ev.endDate, lang)}`}
      </p>
      <p className="mt-1 flex items-center gap-2 text-sm text-muted">
        <MapPin className="size-4 shrink-0" aria-hidden />
        {ev.location}
      </p>
      <span className="mt-4 text-sm font-semibold text-brand-700">{t.details} →</span>
    </Link>
  )
}
