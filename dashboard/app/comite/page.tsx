'use client'

import { useCallback, useEffect, useState } from 'react'
import { BellRing, Loader2 } from 'lucide-react'
import { Restricted } from '@/components/restricted'
import { Button, Card, CardTitle, Empty, Kpi, PageHeader } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { dateFr, num, pct } from '@/lib/format'
import type { CommitteeEvent } from '@/lib/types'
import { cn } from '@/lib/utils'

const SUB_STATUS: Record<string, string> = {
  SUBMITTED: 'Soumise',
  UNDER_REVIEW: 'En évaluation',
  ACCEPTED: 'Acceptée',
  MINOR_REVISION: 'Révision mineure',
  REVISED: 'Révisée',
  REJECTED: 'Refusée',
}
const REC: Record<string, string> = { ACCEPT: 'Accepter', MINOR_REVISION: 'Révision', REJECT: 'Refuser' }

/** CO-06 — Tableau de bord du président : avancement des évaluations, notes, décisions, relance des retardataires. */
export default function CommitteePage() {
  const [events, setEvents] = useState<CommitteeEvent[] | null>(null)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await api<{ events: CommitteeEvent[] }>('/dashboard/committee')
      setEvents(r.events)
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setDenied(true)
      else setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    let off = false
    api<{ events: CommitteeEvent[] }>('/dashboard/committee')
      .then((r) => !off && setEvents(r.events))
      .catch((e) => {
        if (off) return
        if (e instanceof ApiError && e.status === 403) setDenied(true)
        else setError((e as Error).message)
      })
    return () => {
      off = true
    }
  }, [])

  const remind = async (id: string) => {
    setBusy(id)
    try {
      const r = await api<{ late: number; reminded: number; skipped: number }>(`/dashboard/committee/${id}/remind`, { method: 'POST' })
      setNotice((n) => ({
        ...n,
        [id]: r.reminded
          ? `${r.reminded} évaluateur(s) relancé(s) par notification et e-mail.`
          : r.late
            ? 'Déjà relancés au cours des dernières 24 h.'
            : 'Aucune évaluation en retard.',
      }))
      await load()
    } catch (e) {
      setNotice((n) => ({ ...n, [id]: (e as Error).message }))
    } finally {
      setBusy(null)
    }
  }

  if (denied) return <Restricted what="Les comités scientifiques" />
  if (error) return <p className="text-sm text-brand-red" role="alert">{error}</p>
  if (!events)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement…
      </p>
    )

  return (
    <>
      <PageHeader
        title="Comité scientifique"
        description="Avancement des évaluations, notes et décisions. Les évaluateurs restent désignés par leur libellé anonyme et les auteurs ne sont pas affichés."
      />
      {events.length === 0 && <Empty>Aucune manifestation validée dont vous pilotez le comité.</Empty>}
      <div className="flex flex-col gap-6">
        {events.map((ev) => (
          <Card key={ev.id}>
            <CardTitle
              title={ev.title}
              hint={ev.reviewDeadline ? `Date limite des évaluations : ${dateFr(ev.reviewDeadline)}` : 'Pas de date limite d’évaluation'}
              action={
                <Button onClick={() => remind(ev.id)} disabled={busy === ev.id || ev.progress.late === 0} variant={ev.progress.late ? 'primary' : 'outline'}>
                  <BellRing className="size-4" aria-hidden /> Relancer les retardataires ({ev.progress.late})
                </Button>
              }
            />
            {notice[ev.id] && (
              <p className="-mt-2 mb-3 text-sm text-primary" role="status">
                {notice[ev.id]}
              </p>
            )}
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Kpi label="Soumissions" value={num(ev.progress.submissions)} sub={`${num(ev.progress.decided)} décidées`} />
              <Kpi label="Évaluations rendues" value={`${num(ev.progress.done)} / ${num(ev.progress.assigned)}`} sub={pct(ev.progress.rate)} />
              <Kpi label="En retard" value={num(ev.progress.late)} tone={ev.progress.late ? 'warn' : 'default'} />
              <Kpi label="En attente de décision" value={num(ev.progress.submissions - ev.progress.decided)} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Soumission</th>
                    <th className="py-2 pr-3 font-medium">Statut</th>
                    <th className="py-2 pr-3 text-right font-medium">Évaluations</th>
                    <th className="py-2 pr-3 text-right font-medium">Note moy. /20</th>
                    <th className="py-2 font-medium">Avis des évaluateurs</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ev.submissions.map((s) => (
                    <tr key={s.id} className="align-top">
                      <td className="py-2.5 pr-3">
                        <span className="font-mono text-xs text-muted-foreground">{s.number}</span>
                        <p className="font-medium" dir="auto">
                          {s.title}
                        </p>
                        <p className="text-xs text-muted-foreground">{s.theme}</p>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{SUB_STATUS[s.status] ?? s.status}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {s.done} / {s.assigned}
                        {s.late.length > 0 && <p className="text-xs font-medium text-brand-red">{s.late.length} en retard</p>}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{s.averageScore == null ? '—' : String(s.averageScore).replace('.', ',')}</td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {s.recommendations.map((r) => (
                            <span key={r.label} className={cn('rounded-full px-2 py-0.5 text-xs', r.recommendation === 'REJECT' ? 'bg-brand-red/10 text-brand-red' : r.recommendation === 'ACCEPT' ? 'bg-primary/10 text-primary' : 'bg-amber-100 text-amber-800')}>
                              {r.label} : {REC[r.recommendation]} ({String(r.score).replace('.', ',')})
                            </span>
                          ))}
                          {s.late.map((l) => (
                            <span key={l.label} className="rounded-full border border-brand-red/30 px-2 py-0.5 text-xs text-brand-red">
                              {l.label} : attendue le {dateFr(l.dueAt)}
                              {l.remindedAt ? ` · relancé le ${dateFr(l.remindedAt)}` : ''}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              La décision (accepter, refuser, révision mineure) se prend dans{' '}
              <a href="/espace/comite" className="font-medium text-primary hover:underline">
                l’espace du comité
              </a>{' '}
              sur la plateforme.
            </p>
          </Card>
        ))}
      </div>
    </>
  )
}
