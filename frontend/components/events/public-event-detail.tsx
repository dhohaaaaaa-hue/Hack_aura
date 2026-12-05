'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { CalendarDays, CalendarX2, FileUp, FlaskConical, Languages, Mail, MapPin, Mic, Ticket, Users } from 'lucide-react'
import { useLocale } from '@/components/i18n/locale-provider'
import { EmptyState } from '@/components/shared/page-blocks'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { isLocale } from '@/lib/i18n'
import type { ParticipantCategory, ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'
import { eventCover } from '@/lib/event-covers'


export function PublicEventDetail({ id }: { id: string }) {
  const params = useSearchParams()
  const { t: all, locale, setLocale, date, range, money } = useLocale()
  const t = all.detail
  const { data: event, loading, error } = useApi<ScientificEvent>(`/public/events/${encodeURIComponent(id)}`)
  // Lien direct vers une version linguistique (?lang=en, alternate hreflang) : on adopte cette langue.
  const requested = params.get('lang')
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current) return
    applied.current = true
    if (isLocale(requested) && requested !== locale) setLocale(requested)
  }, [requested, locale, setLocale])

  if (loading && !event)
    return (
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-16 md:px-6">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  if (!event)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState icon={CalendarX2} title={t.notFoundTitle} description={locale === 'fr' && error ? error : t.notFoundText} />
      </div>
    )

  const hasEn = !!event.titleEn
  // Contenu saisi par l'organisateur : version anglaise si elle existe, sinon le texte français d'origine.
  const en = locale === 'en' && hasEn
  const contentLang = en ? 'en' : 'fr'
  const title = en ? event.titleEn! : event.title
  const description = en && event.descriptionEn ? event.descriptionEn : event.description
  const themes = en && event.themesEn?.length ? event.themesEn : event.themes
  const fmtDate = (d: string) => date(d)
  const fmtRange = (a: string, b: string) => range(a, b)
  const cfpOpen = !!event.cfp?.isOpen
  // Même règle que le serveur : plus d'inscription après le dernier jour.
  const ended = (event.endDate || event.startDate) < new Date().toISOString().slice(0, 10)

  const deadlines = [
    event.submissionDeadline && { label: t.deadline, date: event.submissionDeadline },
    event.notificationDate && { label: t.notification, date: event.notificationDate },
    event.registrationDeadline && { label: t.closing, date: event.registrationDeadline },
    { label: t.opening, date: event.startDate },
  ].filter(Boolean) as { label: string; date: string }[]

  const days = Array.from(new Set(event.program.map((p) => p.day)))

  return (
    <article lang={locale}>
      <header className="relative isolate overflow-hidden bg-navy text-navy-foreground">
        <Image src={eventCover(event)} alt="" fill priority sizes="100vw" className="-z-10 object-cover opacity-30" />
        <div className="absolute inset-0 -z-10 bg-navy/60" aria-hidden />
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-16 md:px-6 md:py-24">
          <nav aria-label={t.events} className="text-sm text-navy-foreground/70">
            <Link href="/" className="hover:text-navy-foreground">{t.home}</Link>
            <span className="mx-2">/</span>
            <Link href="/manifestations" className="hover:text-navy-foreground">{t.events}</Link>
          </nav>
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-fit rounded-md bg-brand-red px-2.5 py-1 text-xs font-semibold text-brand-red-foreground">{all.eventTypes[event.type] ?? event.type}</span>
            {hasEn && (
              <button
                type="button"
                onClick={() => setLocale(locale === 'en' ? 'fr' : 'en')}
                className="inline-flex items-center gap-1.5 rounded-md border border-navy-foreground/30 px-2.5 py-1 text-xs font-medium hover:bg-navy-foreground/10"
                lang={locale === 'en' ? 'fr' : 'en'}
              >
                <Languages className="size-3.5" aria-hidden />
                {locale === 'en' ? 'Français' : 'English'}
              </button>
            )}
          </div>
          <h1 lang={contentLang} className="max-w-4xl text-3xl leading-tight font-extrabold text-balance md:text-5xl">{title}</h1>
          {locale !== contentLang && <p className="text-xs text-navy-foreground/70">{t.contentInFrench}</p>}
          <ul className="flex flex-col gap-3 text-sm text-navy-foreground/85 md:flex-row md:flex-wrap md:gap-8">
            <li className="flex items-center gap-2"><CalendarDays className="size-4" aria-hidden />{fmtRange(event.startDate, event.endDate)}</li>
            <li className="flex items-center gap-2"><MapPin className="size-4" aria-hidden /><bdi>{event.location}</bdi></li>
            <li className="flex items-center gap-2"><FlaskConical className="size-4" aria-hidden /><bdi>{event.laboratory}</bdi></li>
          </ul>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            {ended ? (
              <span className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-navy-foreground/20 px-5 text-sm text-navy-foreground/70">
                <Ticket className="size-4" aria-hidden />
                {t.ended}
              </span>
            ) : (
              <Link href={`/manifestations/${event.slug}/inscription`} className={cn(buttonVariants(), 'h-11 px-5')}>
                <Ticket aria-hidden />
                {t.register}
              </Link>
            )}
            {cfpOpen ? (
              <Link
                href={`/espace/soumissions/nouvelle?event=${event.id}`}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-navy-foreground/30 px-5 text-sm font-medium transition-colors hover:bg-navy-foreground/10"
              >
                <FileUp className="size-4" aria-hidden />
                {t.submit}
              </Link>
            ) : event.cfp?.published ? (
              <span className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-navy-foreground/20 px-5 text-sm text-navy-foreground/70">
                <FileUp className="size-4" aria-hidden />
                {t.cfpClosed}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:px-6 lg:grid-cols-[1fr_340px]">
        <Tabs defaultValue="presentation" className="flex min-w-0 flex-col gap-6">
          <TabsList className="w-full max-w-full justify-start overflow-x-auto sm:w-fit">
            <TabsTrigger value="presentation">{t.tabs[0]}</TabsTrigger>
            <TabsTrigger value="programme">{t.tabs[1]}</TabsTrigger>
            <TabsTrigger value="comites">{t.tabs[2]}</TabsTrigger>
            <TabsTrigger value="inscription">{t.tabs[3]}</TabsTrigger>
          </TabsList>

          <TabsContent value="presentation" className="flex flex-col gap-10">
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">{t.about}</h2>
              <p lang={contentLang} dir="auto" className="leading-relaxed text-pretty text-muted-foreground">{description}</p>
            </section>
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">{t.objectives}</h2>
              <ul lang="fr" dir="auto" className="flex flex-col gap-2">
                {event.objectives.map((o) => (
                  <li key={o} className="flex gap-3 leading-relaxed text-muted-foreground">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                    {o}
                  </li>
                ))}
              </ul>
            </section>
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">{t.topics}</h2>
              <ul lang={contentLang} className="flex flex-wrap gap-2">
                {themes.map((th) => (
                  <li key={th} className="rounded-full border bg-surface px-3 py-1.5 text-sm text-foreground">{th}</li>
                ))}
              </ul>
            </section>
            {event.speakers.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="text-xl font-bold">{t.speakers}</h2>
                <ul className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                  {event.speakers.map((s) => (
                    <li key={s.name} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                      <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 font-heading text-sm font-bold text-primary">
                        {s.name.replace(/^(Pr\.|Dr\.)\s/, '').split(' ').map((n) => n[0]).join('')}
                      </span>
                      <div>
                        <p className="font-semibold">{s.name}</p>
                        <p className="text-sm text-muted-foreground">{s.affiliation}</p>
                      </div>
                      <p className="flex items-center gap-2 text-sm text-primary"><Mic className="size-3.5" aria-hidden />{s.topic}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </TabsContent>

          <TabsContent value="programme" className="flex flex-col gap-8">
            {days.length === 0 && <p className="text-muted-foreground">{t.noProgram}</p>}
            {days.map((d) => (
              <section key={d} className="flex flex-col gap-3">
                <h2 className="font-heading text-lg font-bold">{d}</h2>
                <ol className="flex flex-col divide-y rounded-xl border bg-card">
                  {event.program.filter((p) => p.day === d).map((p) => (
                    <li key={p.time + p.title} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:gap-6">
                      <time className="w-16 shrink-0 font-mono text-sm font-semibold text-primary">{p.time}</time>
                      <div className="flex flex-col">
                        <span className="font-medium">{p.title}</span>
                        {p.speaker && <span className="text-sm text-muted-foreground">{p.speaker}</span>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </TabsContent>

          <TabsContent value="comites" className="grid gap-6 md:grid-cols-2">
            {[
              { title: t.sci, list: event.scientificCommittee },
              { title: t.org, list: event.organizingCommittee },
            ].map((c) => (
              <section key={c.title} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                <h2 className="flex items-center gap-2 font-semibold"><Users className="size-4 text-primary" aria-hidden />{c.title}</h2>
                <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
                  {c.list.length ? c.list.map((m) => <li key={m}>{m}</li>) : <li>{t.pending}</li>}
                </ul>
              </section>
            ))}
          </TabsContent>

          <TabsContent value="inscription">
            <div className="overflow-hidden rounded-xl border">
              <table className="w-full text-sm">
                <caption className="sr-only">{t.fees}</caption>
                <thead className="bg-surface text-start">
                  <tr><th className="p-4 text-start font-semibold">{t.category}</th><th className="p-4 text-end font-semibold">{t.amount}</th></tr>
                </thead>
                <tbody className="divide-y">
                  {(Object.keys(event.fees) as ParticipantCategory[]).map((c) => (
                    <tr key={c}><td className="p-4">{all.categories[c][0]}</td><td className="p-4 text-end font-semibold tabular-nums">{money(event.fees[c])}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>
        </Tabs>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-28 lg:self-start">
          <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
            <h2 className="font-semibold">{t.dates}</h2>
            <ol className="relative flex flex-col gap-5 border-s-2 border-border ps-5">
              {deadlines.map((d, i) => (
                <li key={d.label} className="relative">
                  <span className={cn('absolute -start-[1.6rem] top-1 size-3 rounded-full border-2 border-background', i === 0 ? 'bg-brand-red' : 'bg-primary')} aria-hidden />
                  <p className="text-xs text-muted-foreground">{d.label}</p>
                  <p className={cn('text-sm font-semibold', i === 0 && 'text-brand-red')}>{fmtDate(d.date)}</p>
                </li>
              ))}
            </ol>
          </section>
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
            <h2 className="font-semibold">{t.contact}</h2>
            <p className="text-sm text-muted-foreground">{t.responsible}{locale === 'fr' ? ' : ' : ': '}<span className="font-medium text-foreground">{event.responsible}</span></p>
            <a href={`mailto:${event.contactEmail}`} className="flex items-center gap-2 text-sm font-medium text-primary hover:underline">
              <Mail className="size-4" aria-hidden /><span dir="ltr">{event.contactEmail}</span>
            </a>
          </section>
        </aside>
      </div>
    </article>
  )
}
