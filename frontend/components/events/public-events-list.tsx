'use client'

import { useMemo, useState } from 'react'
import { CalendarX2, Search } from 'lucide-react'
import { EventCard } from '@/components/events/event-card'
import { useLocale } from '@/components/i18n/locale-provider'
import { EmptyState } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useApp } from '@/lib/store'
import type { EventType } from '@/lib/types'
import { cn } from '@/lib/utils'

const types: (EventType | 'Tous')[] = ['Tous', 'Conférence internationale', 'Conférence nationale', 'Séminaire', 'Workshop', 'Journée d’étude', 'Symposium', 'Compétition scientifique']

export function PublicEventsList() {
  const { events } = useApp()
  const { t } = useLocale()
  const [query, setQuery] = useState('')
  const [type, setType] = useState<(typeof types)[number]>('Tous')

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return events
      .filter((e) => e.status === 'validee')
      .filter((e) => type === 'Tous' || e.type === type)
      .filter((e) => !q || [e.title, e.laboratory, ...e.themes].join(' ').toLowerCase().includes(q))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
  }, [events, query, type])

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-xs md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.events.searchPlaceholder}
            className="h-10 ps-9"
            aria-label={t.events.searchAria}
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.events.filterAria}>
          {types.map((ty) => (
            <button
              key={ty}
              type="button"
              onClick={() => setType(ty)}
              aria-pressed={type === ty}
              className={cn(
                'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                type === ty ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted',
              )}
            >
              {ty === 'Tous' ? t.events.all : t.eventTypes[ty]}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {t.events.found(results.length)}
      </p>
      {results.length ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={CalendarX2}
          title={t.events.emptyTitle}
          description={t.events.emptyText}
          action={
            <Button variant="outline" onClick={() => { setQuery(''); setType('Tous') }}>
              {t.events.reset}
            </Button>
          }
        />
      )}
    </div>
  )
}
