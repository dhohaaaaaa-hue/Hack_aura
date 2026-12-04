import Link from 'next/link'
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  FlaskConical,
  GraduationCap,
  Mic2,
  Presentation,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react'
import { formatDateL, formatNumberL } from '@/lib/i18n'
import { getMessages } from '@/lib/i18n-server'
import { SectionHeading } from '@/components/home/section-heading'
import { serverFetch } from '@/lib/server-api'
import type { Announcement, Laboratory } from '@/lib/types'


export async function StatsBand() {
  const { t, locale } = await getMessages()
  const platformStats = (await serverFetch<{ manifestations: number; participants: number; communications: number; laboratoires: number }>('/public/stats')) ?? {
    manifestations: 0,
    participants: 0,
    communications: 0,
    laboratoires: 0,
  }
  const stats = [
    { label: t.home.stats[0], value: platformStats.manifestations },
    { label: t.home.stats[1], value: platformStats.participants },
    { label: t.home.stats[2], value: platformStats.communications },
    { label: t.home.stats[3], value: platformStats.laboratoires },
  ]
  return (
    <section aria-label={t.home.statsAria} className="bg-navy text-navy-foreground">
      <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-y-8 px-4 py-12 md:grid-cols-4 md:px-6">
        {stats.map((s, i) => (
          <div key={s.label} className={i > 0 ? 'flex flex-col gap-1 md:border-s md:border-navy-foreground/15 md:ps-8' : 'flex flex-col gap-1'}>
            <dt className="order-2 text-sm text-navy-foreground/70">{s.label}</dt>
            <dd className="order-1 font-heading text-3xl font-bold tabular-nums md:text-4xl">
              {formatNumberL(locale, s.value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const categoryMeta = [
  { icon: Presentation, types: ['INTERNATIONAL_CONFERENCE', 'NATIONAL_CONFERENCE'] },
  { icon: Mic2, types: ['SEMINAR'] },
  { icon: Wrench, types: ['WORKSHOP'] },
  { icon: BookOpenCheck, types: ['STUDY_DAY'] },
  { icon: GraduationCap, types: ['SYMPOSIUM'] },
  { icon: Trophy, types: ['COMPETITION'] },
]

export async function Categories() {
  const { t } = await getMessages()
  const categories = categoryMeta.map((c, i) => ({ ...c, title: t.home.categories[i][0], text: t.home.categories[i][1] }))
  const byType = (await serverFetch<{ byType?: Record<string, number> }>('/public/stats'))?.byType ?? {}
  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-20 md:px-6">
      <SectionHeading
        eyebrow={t.home.categoriesEyebrow}
        title={t.home.categoriesTitle}
        description={t.home.categoriesText}
      />
      <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c) => ({ ...c, count: c.types.reduce((n, t) => n + (byType[t] ?? 0), 0) })).map((c) => (
          <li key={c.title} className="flex flex-col gap-4 bg-card p-6 transition-colors hover:bg-surface">
            <div className="flex items-center justify-between">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <c.icon className="size-5" aria-hidden />
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">{t.home.published(c.count)}</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-semibold text-foreground">{c.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{c.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export async function HowItWorks() {
  const { t } = await getMessages()
  const steps = t.home.steps.map(([title, text]) => ({ title, text }))
  return (
    <section id="fonctionnement" className="scroll-mt-28 border-y bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-20 md:px-6">
        <SectionHeading eyebrow={t.home.howEyebrow} title={t.home.howTitle} />
        <ol className="grid gap-8 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {steps.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-sm font-bold text-primary-foreground">
                  {i + 1}
                </span>
                {i < steps.length - 1 && <span className="hidden h-px flex-1 bg-primary/30 lg:block" aria-hidden />}
              </div>
              <h3 className="text-lg font-semibold text-foreground">{s.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export async function Laboratories() {
  const { t } = await getMessages()
  const laboratories = (await serverFetch<{ laboratories: Laboratory[] }>('/referential', 300))?.laboratories ?? []
  return (
    <section id="laboratoires" className="mx-auto flex max-w-7xl scroll-mt-28 flex-col gap-10 px-4 py-20 md:px-6">
      <SectionHeading
        eyebrow={t.home.labsEyebrow}
        title={t.home.labsTitle}
        description={t.home.labsText}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {laboratories.map((l) => (
          <article key={l.acronym} className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
            <div className="flex items-start gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-lg border bg-surface font-heading text-sm font-bold text-navy">
                {l.acronym.slice(0, 4)}
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="text-sm leading-snug font-semibold text-foreground">{l.name}</h3>
                <p className="text-xs text-muted-foreground">{l.faculty}</p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <FlaskConical className="size-3.5 text-primary" aria-hidden />
                {l.domain}
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="size-3.5" aria-hidden />
                {t.home.researchers(l.members)}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export async function Announcements() {
  const { t, locale } = await getMessages()
  const announcements = (await serverFetch<Array<Announcement & { href?: string }>>('/public/announcements')) ?? []
  return (
    <section className="border-t bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-20 md:px-6">
        <SectionHeading eyebrow={t.home.newsEyebrow} title={t.home.newsTitle} />
        {announcements.length === 0 && <p className="text-sm text-muted-foreground">{t.home.noNews}</p>}
        <ul className="grid gap-4 md:grid-cols-2">
          {announcements.map((a) => (
            <li key={a.id} lang="fr" className="flex flex-col gap-3 rounded-xl border bg-card p-6 shadow-xs">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">{a.tag}</span>
                <time dateTime={a.date} className="text-muted-foreground">
                  {formatDateL(locale, a.date)}
                </time>
              </div>
              <h3 className="font-semibold text-balance text-foreground">
                {a.href ? <Link href={a.href} className="hover:text-primary">{a.title}</Link> : a.title}
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{a.excerpt}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export async function CallToAction() {
  const { t } = await getMessages()
  return (
    <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
      <div className="flex flex-col items-start gap-6 rounded-2xl bg-primary p-8 text-primary-foreground md:flex-row md:items-center md:justify-between md:p-12">
        <div className="flex max-w-xl flex-col gap-3">
          <Award className="size-8" aria-hidden />
          <h2 className="text-2xl font-bold text-balance md:text-3xl">{t.home.ctaTitle}</h2>
          <p className="leading-relaxed text-primary-foreground/85">
            {t.home.ctaText}
          </p>
        </div>
        <Link
          href="/espace/manifestations/nouvelle"
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-background px-5 text-sm font-semibold text-primary transition-colors hover:bg-surface"
        >
          {t.home.ctaButton}
          <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
        </Link>
      </div>
    </section>
  )
}

