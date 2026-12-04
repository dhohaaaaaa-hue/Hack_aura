'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Loading } from '@/components/loading'
import { Card, Empty, PageHeader, StatusPill } from '@/components/ui'
import { useDashboard, useOverview } from '@/lib/data'
import { da, num } from '@/lib/format'
import { STATUS_LABELS, type Organizer } from '@/lib/types'
import { qs, useFetch } from '@/lib/use-fetch'
import { cn } from '@/lib/utils'

export default function TeachersPage() {
  const { data: overview } = useOverview()
  const { year } = useDashboard()
  const { data, error } = useFetch<{ organizers: Organizer[] }>(`/dashboard/organizers${qs({ year })}`)
  const [open, setOpen] = useState<string | null>(null)
  const fin = overview.scope.financial

  return (
    <>
      <PageHeader title="Enseignants" description="Chaque enseignant ou directeur de laboratoire qui a proposé une manifestation dans votre périmètre, avec les inscriptions de chacune." />
      {error && <p className="text-sm text-brand-red" role="alert">{error}</p>}
      {!data && !error && <Loading />}
      {data && data.organizers.length === 0 && <Empty>Aucune manifestation proposée dans ce périmètre.</Empty>}
      <div className="flex flex-col gap-3">
        {data?.organizers.map((o) => {
          const isOpen = open === o.id
          return (
            <Card key={o.id} className="p-0">
              <button className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 p-4 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : o.id)}>
                <div className="min-w-56 flex-1">
                  <p className="font-semibold">{o.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {o.position}
                    {o.laboratory && ` · ${o.laboratory}`}
                  </p>
                </div>
                <dl className="grid grid-cols-3 gap-x-6 gap-y-1 text-sm sm:grid-cols-6">
                  {[
                    ['Manifestations', num(o.totals.events)],
                    ['Validées', num(o.totals.approved)],
                    ['Inscriptions', num(o.totals.registrations)],
                    ['Étudiants', num(o.totals.students)],
                    ['Négociées', num(o.totals.negotiated)],
                    fin ? ['Recettes', da(o.totals.revenue)] : ['Présents', num(o.totals.present)],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="font-semibold tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                <ChevronDown className={cn('size-4 shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden />
              </button>
              {isOpen && (
                <div className="overflow-x-auto border-t">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 font-medium">Manifestation</th>
                        <th className="px-3 py-2 font-medium">Statut</th>
                        <th className="px-3 py-2 text-right font-medium">Inscrits</th>
                        <th className="px-3 py-2 text-right font-medium">dont étudiants</th>
                        <th className="px-3 py-2 text-right font-medium">Confirmés</th>
                        <th className="px-3 py-2 text-right font-medium">Présents</th>
                        <th className="px-3 py-2 text-right font-medium">Négociés</th>
                        {fin && <th className="px-4 py-2 text-right font-medium">Recettes</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {o.events.map((e) => (
                        <tr key={e.id}>
                          <td className="px-4 py-2">
                            <span dir="auto">{e.title}</span>
                            <p className="text-xs text-muted-foreground">
                              {e.type} · {e.startDate}
                            </p>
                          </td>
                          <td className="px-3 py-2"><StatusPill status={e.status} label={STATUS_LABELS[e.status] ?? e.status} /></td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(e.registrations)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(e.students)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(e.confirmed)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(e.present)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(e.negotiated)}</td>
                          {fin && <td className="px-4 py-2 text-right tabular-nums">{da(e.revenue)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )
        })}
      </div>
    </>
  )
}
