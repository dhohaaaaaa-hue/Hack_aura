'use client'

import { useMemo, useState } from 'react'
import { CalendarX2, Search } from 'lucide-react'
import { EventCard } from '@/components/events/event-card'
import { EmptyState } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useApp } from '@/lib/store'
import type { EventType } from '@/lib/types'
import { cn } from '@/lib/utils'

const types: (EventType | 'Tous')[] = ['Tous', 'Conférence internationale', 'Conférence nationale', 'Séminaire', 'Workshop', 'Journée d’étude', 'Symposium', 'Compétition scientifique']

export function PublicEventsList() {
  const { events } = useApp()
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
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par titre, laboratoire ou thématique…"
            className="h-10 pl-9"
            aria-label="Rechercher une manifestation"
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par type">
          {types.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cn(
                'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                type === t ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted',
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {results.length} manifestation{results.length > 1 ? 's' : ''} trouvée{results.length > 1 ? 's' : ''}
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
          title="Aucune manifestation trouvée"
          description="Modifiez vos critères de recherche ou consultez l’ensemble de l’agenda."
          action={
            <Button variant="outline" onClick={() => { setQuery(''); setType('Tous') }}>
              Réinitialiser les filtres
            </Button>
          }
        />
      )}
    </div>
  )
}
