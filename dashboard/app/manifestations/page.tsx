'use client'

import { useMemo, useState } from 'react'
import { Download, FileText, Search } from 'lucide-react'
import { Button, Card, Empty, PageHeader, StatusPill } from '@/components/ui'
import { download } from '@/lib/api'
import { useDashboard, useOverview } from '@/lib/data'
import { da, num } from '@/lib/format'
import { PHASE_LABELS, STATUS_LABELS } from '@/lib/types'

export default function EventsPage() {
  const { data } = useOverview()
  const { year } = useDashboard()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { scope } = data

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return data.events.filter((e) => (!status || e.status === status) && (!s || `${e.title} ${e.laboratory} ${e.faculty}`.toLowerCase().includes(s)))
  }, [data.events, q, status])

  const exportCsv = async () => {
    setBusy(true)
    setError('')
    try {
      await download(`/dashboard/export.csv${year ? `?year=${year}` : ''}`, `tableau-de-bord-${year ?? 'toutes-annees'}.csv`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Manifestations"
        description={`${num(data.events.length)} manifestation(s) dans votre périmètre.`}
        action={
          <Button onClick={exportCsv} disabled={busy}>
            <Download className="size-4" aria-hidden /> Exporter (CSV)
          </Button>
        }
      />
      {error && <p className="mb-3 text-sm text-brand-red" role="alert">{error}</p>}
      <div className="mb-4 flex flex-wrap gap-3">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">Rechercher</span>
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une manifestation, un laboratoire…" className="h-9 w-full rounded-lg border bg-background pr-3 pl-9 text-sm" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Statut</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-lg border bg-background px-2">
            <option value="">Tous</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Card className="overflow-x-auto p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <Empty>Aucune manifestation ne correspond.</Empty>
          </div>
        ) : (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b bg-muted/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Manifestation</th>
                <th className="px-3 py-2.5 font-medium">Dates</th>
                <th className="px-3 py-2.5 font-medium">Statut</th>
                <th className="px-3 py-2.5 text-right font-medium">Inscrits</th>
                <th className="px-3 py-2.5 text-right font-medium">Présents</th>
                {scope.scientific && <th className="px-3 py-2.5 text-right font-medium">Soumissions</th>}
                {scope.financial && <th className="px-4 py-2.5 text-right font-medium">Recettes</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-muted/40">
                  <td className="px-4 py-3">
                    {e.status === 'validee' ? (
                      <a href={`/manifestations/${e.slug}`} className="font-medium hover:text-primary hover:underline" dir="auto">
                        {e.title}
                      </a>
                    ) : (
                      <span className="font-medium" dir="auto">
                        {e.title}
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {e.type} · {e.laboratory || e.faculty}
                    </p>
                    {e.finalReport && (
                      <button
                        type="button"
                        onClick={() => download(`/events/${e.id}/final-report`, `rapport-final-${e.slug}.pdf`).catch((err) => setError((err as Error).message))}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <FileText className="size-3.5" aria-hidden /> Rapport final (PDF)
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">
                    {e.startDate}
                    <p className="text-xs">{PHASE_LABELS[e.phase]}</p>
                  </td>
                  <td className="px-3 py-3">
                    <StatusPill status={e.status} label={STATUS_LABELS[e.status] ?? e.status} />
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{num(e.registrations)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{num(e.present)}</td>
                  {scope.scientific && (
                    <td className="px-3 py-3 text-right tabular-nums">
                      {num(e.submissions)} <span className="text-xs text-muted-foreground">({num(e.accepted)} acc.)</span>
                    </td>
                  )}
                  {scope.financial && <td className="px-4 py-3 text-right tabular-nums">{da(e.revenue)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  )
}
