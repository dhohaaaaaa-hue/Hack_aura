'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, CalendarDays, MapPin } from 'lucide-react'
import { useLocale } from '@/components/i18n/locale-provider'
import type { ScientificEvent } from '@/lib/types'
import { eventCover } from '@/lib/event-covers'

export function EventCard({ event }: { event: ScientificEvent }) {
  const { t, locale, date, range } = useLocale()
  const title = locale === 'en' && event.titleEn ? event.titleEn : event.title
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow hover:shadow-md">
      <div className="relative aspect-[16/9] overflow-hidden bg-muted">
        <Image
          src={eventCover(event)}
          alt=""
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute start-3 top-3 rounded-md bg-background/95 px-2 py-1 text-xs font-semibold text-foreground shadow-xs">
          {t.eventTypes[event.type] ?? event.type}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-primary" dir="auto">{event.laboratory}</p>
          <h3 className="line-clamp-2 text-base leading-snug font-semibold text-foreground text-balance">
            <Link href={`/manifestations/${event.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              <span className="relative" lang={title === event.title ? 'fr' : 'en'}>{title}</span>
            </Link>
          </h3>
        </div>
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <CalendarDays className="size-4 shrink-0" aria-hidden />
            {range(event.startDate, event.endDate)}
          </li>
          <li className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="line-clamp-1" dir="auto">{event.location}</span>
          </li>
        </ul>
        <div className="mt-auto flex items-center justify-between border-t pt-4 text-xs">
          <span className="text-muted-foreground">
            {event.submissionDeadline ? (
              <>{t.events.submissionsUntil} <span className="font-semibold text-brand-red">{date(event.submissionDeadline, { day: 'numeric', month: 'short' })}</span></>
            ) : (
              t.events.noCfp
            )}
          </span>
          <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-primary rtl:-scale-x-100" aria-hidden />
        </div>
      </div>
    </article>
  )
}
