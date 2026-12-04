import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, CalendarDays, MapPin } from 'lucide-react'
import { formatDate, formatDateRange } from '@/lib/labels'
import type { ScientificEvent } from '@/lib/types'

export function EventCard({ event }: { event: ScientificEvent }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow hover:shadow-md">
      <div className="relative aspect-[16/9] overflow-hidden bg-muted">
        <Image
          src={event.cover || '/placeholder.svg'}
          alt=""
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute top-3 left-3 rounded-md bg-background/95 px-2 py-1 text-xs font-semibold text-foreground shadow-xs">
          {event.type}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-primary">{event.laboratory}</p>
          <h3 className="line-clamp-2 text-base leading-snug font-semibold text-foreground text-balance">
            <Link href={`/manifestations/${event.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              <span className="relative">{event.title}</span>
            </Link>
          </h3>
        </div>
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <CalendarDays className="size-4 shrink-0" aria-hidden />
            {formatDateRange(event.startDate, event.endDate)}
          </li>
          <li className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="line-clamp-1">{event.location}</span>
          </li>
        </ul>
        <div className="mt-auto flex items-center justify-between border-t pt-4 text-xs">
          <span className="text-muted-foreground">
            {event.submissionDeadline ? (
              <>Soumissions jusqu’au <span className="font-semibold text-brand-red">{formatDate(event.submissionDeadline, { day: 'numeric', month: 'short' })}</span></>
            ) : (
              'Sans appel à communications'
            )}
          </span>
          <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden />
        </div>
      </div>
    </article>
  )
}
