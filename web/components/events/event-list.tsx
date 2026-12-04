import Link from 'next/link'
import { Badge, Empty } from '@/components/ui'
import { date, money } from '@/lib/api'
import { STATUS, type EventDto } from '@/lib/events'

export function EventList({ events, empty }: { events: EventDto[]; empty: string }) {
  if (!events.length) return <Empty>{empty}</Empty>
  return (
    <ul className="grid gap-3">
      {events.map((e) => (
        <li key={e.id}>
          <Link href={`/espace/evenements/${e.id}`} className="block rounded-xl border border-line bg-white p-4 shadow-sm transition hover:border-brand-600">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">{e.typeLabel}</span>
              <Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge>
            </div>
            <p className="mt-1 font-semibold text-ink">{e.title}</p>
            <p className="mt-1 text-sm text-muted">
              {date(e.startDate)}
              {e.endDate !== e.startDate && ` → ${date(e.endDate)}`} · {e.location} · {e.laboratoryCode ?? e.faculty} · budget prévisionnel {money(e.budgetEstimated)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  )
}
