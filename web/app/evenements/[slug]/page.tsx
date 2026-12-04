import { CalendarDays, ExternalLink, FileText, MapPin, Ticket, Users } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/components/site-header'
import { fmtDate, fmtMoney, langOf, T, type Lang, type PublicEvent } from '@/lib/public'
import { serverGet } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> }

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const ev = await serverGet<PublicEvent>(`/public/events/${(await params).slug}`)
  if (!ev) return { title: 'Événement introuvable' }
  const lang = langOf((await searchParams).lang)
  const title = lang === 'en' && ev.titleEn ? ev.titleEn : ev.title
  return { title, description: (lang === 'en' && ev.descriptionEn ? ev.descriptionEn : ev.description).slice(0, 160), openGraph: { title, type: 'website' } }
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-line bg-white p-5 shadow-sm sm:p-6">
      <h2 id={id} className="text-lg font-bold text-ink">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

export default async function PublicEventPage({ params, searchParams }: Props) {
  const { slug } = await params
  const lang: Lang = langOf((await searchParams).lang)
  const ev = await serverGet<PublicEvent>(`/public/events/${slug}`)
  if (!ev) notFound()
  const t = T[lang]
  const title = lang === 'en' && ev.titleEn ? ev.titleEn : ev.title
  const description = lang === 'en' && ev.descriptionEn ? ev.descriptionEn : ev.description
  const d = ev.importantDates
  const dates = [
    d.submissionDeadline && { label: t.submissionDeadline, value: fmtDate(d.submissionDeadline, lang, true) },
    d.notificationDate && { label: t.notification, value: fmtDate(d.notificationDate, lang) },
    d.registrationDeadline && { label: t.registrationDeadline, value: fmtDate(d.registrationDeadline, lang) },
    { label: t.event, value: d.endDate !== d.startDate ? `${fmtDate(d.startDate, lang)} – ${fmtDate(d.endDate, lang)}` : fmtDate(d.startDate, lang) },
  ].filter(Boolean) as Array<{ label: string; value: string }>
  const q = lang === 'fr' ? '' : `?lang=${lang}`

  const actions = (
    <>
      {ev.links.registration ? (
        <Link href={`${ev.links.registration}${q}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-500 px-5 text-sm font-bold text-ink hover:brightness-95">
          <Ticket className="size-4" aria-hidden /> {t.register}
        </Link>
      ) : (
        <span className="inline-flex min-h-11 items-center rounded-lg bg-white/20 px-5 text-sm font-semibold">{t.registrationClosed}</span>
      )}
      {ev.links.submission && (
        <Link href={ev.links.submission} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/60 px-5 text-sm font-bold text-white hover:bg-white/10">
          <FileText className="size-4" aria-hidden /> {t.submit}
        </Link>
      )}
    </>
  )

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      <SiteHeader lang={lang} path={`/evenements/${ev.slug}`} />
      <main id="contenu">
        <section className="bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 text-white">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">{ev.typeLabel}</span>
              {ev.cfp.open && <span className="rounded-full bg-accent-500 px-3 py-1 text-xs font-bold text-ink">{t.cfpOpen}</span>}
            </div>
            <h1 dir="auto" className="mt-4 max-w-4xl text-2xl font-bold leading-tight sm:text-4xl">{title}</h1>
            <div className="mt-5 flex flex-col gap-2 text-sm text-brand-100 sm:flex-row sm:flex-wrap sm:gap-6">
              <span className="flex items-center gap-2">
                <CalendarDays className="size-4" aria-hidden />
                {dates.at(-1)!.value}
              </span>
              <span className="flex items-center gap-2">
                <MapPin className="size-4" aria-hidden />
                {ev.location}
              </span>
              <span className="flex items-center gap-2">
                <Users className="size-4" aria-hidden />
                {t.organizedBy} {ev.laboratory ?? ev.faculty}
              </span>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">{actions}</div>
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8 lg:grid-cols-[1fr_340px]">
          <div className="flex min-w-0 flex-col gap-5">
            <Section id="presentation" title={t.about}>
              <p dir="auto" className="whitespace-pre-line leading-relaxed text-ink/90">{description}</p>
              <h3 className="mt-4 font-semibold">{t.objectives}</h3>
              <p dir="auto" className="mt-1 whitespace-pre-line text-muted">{ev.objectives}</p>
            </Section>
            <Section id="themes" title={t.themes}>
              <ul className="grid gap-2 sm:grid-cols-2">
                {ev.themes.map((th, i) => (
                  <li key={th.id} className="flex items-start gap-3 rounded-xl bg-surface px-4 py-3">
                    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-700 text-xs font-bold text-white">
                      {i + 1}
                    </span>
                    <span dir="auto" className="font-medium">{th.name}</span>
                  </li>
                ))}
              </ul>
              {ev.cfp.open && (
                <p className="mt-4 text-sm text-muted">
                  <strong className="text-ink">{t.format} :</strong> {ev.cfp.format}
                </p>
              )}
            </Section>
            <Section id="comite" title={t.committee}>
              {ev.committee.length ? (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {ev.committee.map((m) => (
                    <li key={m.name} className="rounded-xl border border-line px-4 py-3">
                      <p className="font-semibold">{m.name}</p>
                      <p className="text-sm text-muted">{m.institution}</p>
                      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
                        {m.role === 'PRESIDENT' ? t.president : t.member}
                        {m.isExternal && ` · ${t.external}`}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">—</p>
              )}
            </Section>
            <Section id="programme" title={t.program}>
              {ev.program ? <p className="whitespace-pre-line">{ev.program}</p> : <p className="text-muted">{t.programSoon}</p>}
            </Section>
          </div>
          <aside className="flex flex-col gap-5">
            <Section id="dates" title={t.dates}>
              <ol className="flex flex-col gap-3">
                {dates.map((x) => (
                  <li key={x.label} className="border-s-4 border-brand-600 ps-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{x.label}</p>
                    <p className="font-semibold">{x.value}</p>
                  </li>
                ))}
              </ol>
            </Section>
            <Section id="tarifs" title={t.fees}>
              <dl className="flex flex-col gap-2">
                {(['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((c) => (
                  <div key={c} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                    <dt>{t[c]}</dt>
                    <dd className="font-bold">{ev.fees[c] ? fmtMoney(ev.fees[c], lang) : t.free}</dd>
                  </div>
                ))}
              </dl>
              {ev.links.registration && (
                <Link href={`${ev.links.registration}${q}`} className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand-700 text-sm font-bold text-white hover:bg-brand-800">
                  <Ticket className="size-4" aria-hidden /> {t.register}
                </Link>
              )}
              {ev.links.submission && (
                <Link href={ev.links.submission} className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm font-bold text-brand-700 hover:bg-surface">
                  <ExternalLink className="size-4" aria-hidden /> {t.submit}
                </Link>
              )}
            </Section>
          </aside>
        </div>
      </main>
    </div>
  )
}
