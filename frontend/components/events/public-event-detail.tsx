'use client'

import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarDays, FileUp, FlaskConical, Mail, MapPin, Mic, Ticket, Users } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { categoryLabels, formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { ParticipantCategory } from '@/lib/types'
import { cn } from '@/lib/utils'

export function PublicEventDetail({ id }: { id: string }) {
  const { events } = useApp()
  const event = events.find((e) => e.id === id)
  if (!event) notFound()

  const deadlines = [
    { label: 'Date limite de soumission', date: event.submissionDeadline },
    event.notificationDate && { label: 'Notification aux auteurs', date: event.notificationDate },
    event.registrationDeadline && { label: 'Clôture des inscriptions', date: event.registrationDeadline },
    { label: 'Ouverture de la manifestation', date: event.startDate },
  ].filter(Boolean) as { label: string; date: string }[]

  const days = Array.from(new Set(event.program.map((p) => p.day)))

  return (
    <article>
      <header className="relative isolate overflow-hidden bg-navy text-navy-foreground">
        <Image src={event.cover || '/placeholder.svg'} alt="" fill priority sizes="100vw" className="-z-10 object-cover opacity-30" />
        <div className="absolute inset-0 -z-10 bg-navy/60" aria-hidden />
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-16 md:px-6 md:py-24">
          <nav aria-label="Fil d’Ariane" className="text-sm text-navy-foreground/70">
            <Link href="/" className="hover:text-navy-foreground">Accueil</Link>
            <span className="mx-2">/</span>
            <Link href="/manifestations" className="hover:text-navy-foreground">Manifestations</Link>
          </nav>
          <span className="w-fit rounded-md bg-brand-red px-2.5 py-1 text-xs font-semibold text-brand-red-foreground">{event.type}</span>
          <h1 className="max-w-4xl text-3xl leading-tight font-extrabold text-balance md:text-5xl">{event.title}</h1>
          <ul className="flex flex-col gap-3 text-sm text-navy-foreground/85 md:flex-row md:flex-wrap md:gap-8">
            <li className="flex items-center gap-2"><CalendarDays className="size-4" aria-hidden />{formatDateRange(event.startDate, event.endDate)}</li>
            <li className="flex items-center gap-2"><MapPin className="size-4" aria-hidden />{event.location}</li>
            <li className="flex items-center gap-2"><FlaskConical className="size-4" aria-hidden />{event.laboratory}</li>
          </ul>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <Link href={`/manifestations/${event.id}/inscription`} className={cn(buttonVariants(), 'h-11 px-5')}>
              <Ticket aria-hidden />
              S’inscrire à la manifestation
            </Link>
            <Link
              href={`/espace/soumissions/nouvelle?event=${event.id}`}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-navy-foreground/30 px-5 text-sm font-medium transition-colors hover:bg-navy-foreground/10"
            >
              <FileUp className="size-4" aria-hidden />
              Soumettre une communication
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:px-6 lg:grid-cols-[1fr_340px]">
        <Tabs defaultValue="presentation" className="flex flex-col gap-6">
          <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
            <TabsTrigger value="presentation">Présentation</TabsTrigger>
            <TabsTrigger value="programme">Programme</TabsTrigger>
            <TabsTrigger value="comites">Comités</TabsTrigger>
            <TabsTrigger value="inscription">Frais d’inscription</TabsTrigger>
          </TabsList>

          <TabsContent value="presentation" className="flex flex-col gap-10">
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">À propos</h2>
              <p className="leading-relaxed text-pretty text-muted-foreground">{event.description}</p>
            </section>
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Objectifs scientifiques</h2>
              <ul className="flex flex-col gap-2">
                {event.objectives.map((o) => (
                  <li key={o} className="flex gap-3 leading-relaxed text-muted-foreground">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                    {o}
                  </li>
                ))}
              </ul>
            </section>
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Thématiques</h2>
              <ul className="flex flex-wrap gap-2">
                {event.themes.map((t) => (
                  <li key={t} className="rounded-full border bg-surface px-3 py-1.5 text-sm text-foreground">{t}</li>
                ))}
              </ul>
            </section>
            {event.speakers.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="text-xl font-bold">Conférenciers invités</h2>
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
            {days.length === 0 && <p className="text-muted-foreground">Le programme détaillé sera publié prochainement.</p>}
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
              { title: 'Comité scientifique', list: event.scientificCommittee },
              { title: 'Comité d’organisation', list: event.organizingCommittee },
            ].map((c) => (
              <section key={c.title} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                <h2 className="flex items-center gap-2 font-semibold"><Users className="size-4 text-primary" aria-hidden />{c.title}</h2>
                <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
                  {c.list.length ? c.list.map((m) => <li key={m}>{m}</li>) : <li>Composition en cours de publication.</li>}
                </ul>
              </section>
            ))}
          </TabsContent>

          <TabsContent value="inscription">
            <div className="overflow-hidden rounded-xl border">
              <table className="w-full text-sm">
                <caption className="sr-only">Frais d’inscription par catégorie</caption>
                <thead className="bg-surface text-left">
                  <tr><th className="p-4 font-semibold">Catégorie</th><th className="p-4 text-right font-semibold">Frais</th></tr>
                </thead>
                <tbody className="divide-y">
                  {(Object.keys(event.fees) as ParticipantCategory[]).map((c) => (
                    <tr key={c}><td className="p-4">{categoryLabels[c]}</td><td className="p-4 text-right font-semibold tabular-nums">{formatDZD(event.fees[c])}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>
        </Tabs>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-28 lg:self-start">
          <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
            <h2 className="font-semibold">Dates importantes</h2>
            <ol className="relative flex flex-col gap-5 border-l-2 border-border pl-5">
              {deadlines.map((d, i) => (
                <li key={d.label} className="relative">
                  <span className={cn('absolute top-1 -left-[1.6rem] size-3 rounded-full border-2 border-background', i === 0 ? 'bg-brand-red' : 'bg-primary')} aria-hidden />
                  <p className="text-xs text-muted-foreground">{d.label}</p>
                  <p className={cn('text-sm font-semibold', i === 0 && 'text-brand-red')}>{formatDate(d.date)}</p>
                </li>
              ))}
            </ol>
          </section>
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
            <h2 className="font-semibold">Contact</h2>
            <p className="text-sm text-muted-foreground">Responsable : <span className="font-medium text-foreground">{event.responsible}</span></p>
            <a href={`mailto:${event.contactEmail}`} className="flex items-center gap-2 text-sm font-medium text-primary hover:underline">
              <Mail className="size-4" aria-hidden />{event.contactEmail}
            </a>
          </section>
        </aside>
      </div>
    </article>
  )
}
