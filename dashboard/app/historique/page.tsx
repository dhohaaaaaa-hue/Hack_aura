'use client'

import { useState } from 'react'
import { Award, CreditCard, FileCheck2, Gavel, ScanLine, UserPlus, type LucideIcon } from 'lucide-react'
import { Loading, Pager } from '@/components/loading'
import { Card, Empty, PageHeader } from '@/components/ui'
import { useDashboard, useOverview } from '@/lib/data'
import type { HistoryItem } from '@/lib/types'
import { qs, useFetch } from '@/lib/use-fetch'

const TYPES: Array<{ key: HistoryItem['type']; label: string; icon: LucideIcon }> = [
  { key: 'validation', label: 'Décisions du doyen et du Rectorat', icon: FileCheck2 },
  { key: 'decision', label: 'Décisions du comité', icon: Gavel },
  { key: 'registration', label: 'Inscriptions', icon: UserPlus },
  { key: 'payment', label: 'Paiements', icon: CreditCard },
  { key: 'attendance', label: 'Présences', icon: ScanLine },
  { key: 'certificate', label: 'Attestations', icon: Award },
]
const ICON = Object.fromEntries(TYPES.map((t) => [t.key, t.icon])) as Record<HistoryItem['type'], LucideIcon>
const stamp = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' })

export default function HistoryPage() {
  const { data: overview } = useOverview()
  const { year } = useDashboard()
  const [type, setType] = useState('')
  const [eventId, setEventId] = useState('')
  const [page, setPage] = useState(1)
  const { data, error } = useFetch<{ total: number; page: number; pageSize: number; items: HistoryItem[] }>(`/dashboard/history${qs({ year, type, eventId, page })}`)

  return (
    <>
      <PageHeader title="Historique" description="Toutes les actions horodatées de votre périmètre, de la plus récente à la plus ancienne (heure d’Alger)." />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Type d’action">
        {[{ key: '', label: 'Tout' }, ...TYPES].map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setType(t.key)
              setPage(1)
            }}
            aria-pressed={type === t.key}
            className={type === t.key ? 'h-8 rounded-full bg-primary px-3 text-sm text-primary-foreground' : 'h-8 rounded-full border bg-background px-3 text-sm hover:bg-muted'}
          >
            {t.label}
          </button>
        ))}
        <select
          aria-label="Manifestation"
          value={eventId}
          onChange={(e) => {
            setEventId(e.target.value)
            setPage(1)
          }}
          className="h-8 max-w-72 rounded-full border bg-background px-3 text-sm"
        >
          <option value="">Toutes les manifestations</option>
          {overview.events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </div>
      <Card className="p-0">
        {error ? (
          <p className="p-5 text-sm text-brand-red" role="alert">{error}</p>
        ) : !data ? (
          <div className="px-5"><Loading /></div>
        ) : data.items.length === 0 ? (
          <div className="p-5"><Empty>Aucune action enregistrée.</Empty></div>
        ) : (
          <>
            <ol className="divide-y">
              {data.items.map((i, k) => {
                const Icon = ICON[i.type]
                return (
                  <li key={`${i.at}-${k}`} className="flex gap-3 px-4 py-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <p className="font-medium" dir="auto">{i.title}</p>
                        <time className="text-xs whitespace-nowrap text-muted-foreground tabular-nums" dateTime={i.at}>{stamp(i.at)}</time>
                      </div>
                      <p className="truncate text-xs text-muted-foreground" dir="auto">{i.event}</p>
                      {(i.detail || i.actor) && (
                        <p className="mt-0.5 text-sm text-muted-foreground" dir="auto">
                          {i.detail}
                          {i.actor && <span>{i.detail ? ' · ' : ''}par {i.actor}</span>}
                        </p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
            <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  )
}
