'use client'

import { useState } from 'react'
import { Check, Download, Search, X } from 'lucide-react'
import { Loading, Pager } from '@/components/loading'
import { Button, Card, CardTitle, Empty, Kpi, PageHeader } from '@/components/ui'
import { download } from '@/lib/api'
import { useDashboard, useOverview } from '@/lib/data'
import { da, num, pct } from '@/lib/format'
import type { RegistrationsResponse } from '@/lib/types'
import { qs, useFetch } from '@/lib/use-fetch'
import { cn } from '@/lib/utils'

const signed = (n: number) => (n === 0 ? '—' : `${n > 0 ? '+' : '−'}${da(Math.abs(n))}`)
const Yes = ({ ok, label }: { ok: boolean; label: string }) =>
  ok ? <Check className="mx-auto size-4 text-primary" aria-label={`${label} : oui`} /> : <X className="mx-auto size-4 text-muted-foreground/60" aria-label={`${label} : non`} />

export default function RegistrationsPage() {
  const { data: overview } = useOverview()
  const { year } = useDashboard()
  const [f, setF] = useState({ eventId: '', category: '', status: '', students: false, negotiated: false, q: '' })
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const params = { year, eventId: f.eventId, category: f.category, status: f.status, students: f.students && '1', negotiated: f.negotiated && '1', q: f.q }
  const { data, error } = useFetch<RegistrationsResponse>(`/dashboard/registrations${qs({ ...params, page })}`)
  const set = (patch: Partial<typeof f>) => {
    setF({ ...f, ...patch })
    setPage(1)
  }
  const n = data?.negotiation

  return (
    <>
      <PageHeader
        title="Inscriptions et négociations"
        description="Chaque inscription du périmètre (étudiants et autres participants), avec le tarif de base, le tarif négocié, le paiement, la présence et l’attestation."
        action={
          <Button onClick={() => download(`/dashboard/registrations.csv${qs(params)}`, 'inscriptions.csv')}>
            <Download className="size-4" aria-hidden /> Exporter (CSV)
          </Button>
        }
      />
      {n && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Kpi label="Inscriptions actives" value={num(n.registrations)} sub={`dont ${num(n.students)} étudiants`} />
          <Kpi label="Tarifs négociés" value={num(n.negotiated)} sub={`${pct(n.rate)} des inscriptions`} />
          <Kpi label="Réductions / hausses" value={`${num(n.discounts)} / ${num(n.increases)}`} />
          <Kpi label="Écart moyen" value={n.averageDelta == null ? '—' : signed(n.averageDelta)} sub="sur les tarifs négociés" />
          <Kpi label="Écart total" value={signed(n.totalDelta)} sub="par rapport aux tarifs de base" tone={n.totalDelta < 0 ? 'warn' : 'default'} />
        </div>
      )}
      {n && n.byCategory.length > 0 && (
        <Card className="mt-6 overflow-x-auto">
          <CardTitle title="Négociations par catégorie" />
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">Catégorie</th>
                <th className="pb-2 text-right font-medium">Inscriptions</th>
                <th className="pb-2 text-right font-medium">Négociées</th>
                <th className="pb-2 text-right font-medium">Total au tarif de base</th>
                <th className="pb-2 text-right font-medium">Total négocié</th>
                <th className="pb-2 text-right font-medium">Écart</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {n.byCategory.map((c) => (
                <tr key={c.label}>
                  <td className="py-2">{c.label}</td>
                  <td className="py-2 text-right tabular-nums">{num(c.count)}</td>
                  <td className="py-2 text-right tabular-nums">{num(c.negotiated)}</td>
                  <td className="py-2 text-right tabular-nums">{da(c.base)}</td>
                  <td className="py-2 text-right tabular-nums">{da(c.negotiatedTotal)}</td>
                  <td className="py-2 text-right tabular-nums">{signed(c.totalDelta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="mt-6 mb-3 flex flex-wrap items-center gap-3">
        <form
          className="relative min-w-60 flex-1"
          onSubmit={(e) => {
            e.preventDefault()
            set({ q: search.trim() })
          }}
        >
          <label className="sr-only" htmlFor="q">Rechercher</label>
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden />
          <input id="q" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => set({ q: search.trim() })} placeholder="Nom, matricule, référence, établissement…" className="h-9 w-full rounded-lg border bg-background pr-3 pl-9 text-sm" />
        </form>
        <select aria-label="Manifestation" value={f.eventId} onChange={(e) => set({ eventId: e.target.value })} className="h-9 max-w-64 rounded-lg border bg-background px-2 text-sm">
          <option value="">Toutes les manifestations</option>
          {overview.events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
        <select aria-label="Catégorie" value={f.category} onChange={(e) => set({ category: e.target.value })} className="h-9 rounded-lg border bg-background px-2 text-sm">
          <option value="">Toutes catégories</option>
          <option value="PRESENTER">Communicant</option>
          <option value="LISTENER">Auditeur</option>
          <option value="STUDENT">Étudiant</option>
          <option value="STAFF">Personnel</option>
        </select>
        <select aria-label="Statut" value={f.status} onChange={(e) => set({ status: e.target.value })} className="h-9 rounded-lg border bg-background px-2 text-sm">
          <option value="">Tous statuts</option>
          <option value="CONFIRMED">Confirmée</option>
          <option value="PENDING_PAYMENT">En attente de paiement</option>
          <option value="CANCELLED">Annulée</option>
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={f.students} onChange={(e) => set({ students: e.target.checked })} /> Étudiants (matricule)
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={f.negotiated} onChange={(e) => set({ negotiated: e.target.checked })} /> Tarif négocié
        </label>
      </div>

      <Card className="overflow-x-auto p-0">
        {error ? (
          <p className="p-5 text-sm text-brand-red" role="alert">{error}</p>
        ) : !data ? (
          <div className="px-5"><Loading /></div>
        ) : data.rows.length === 0 ? (
          <div className="p-5"><Empty>Aucune inscription ne correspond.</Empty></div>
        ) : (
          <>
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="border-b bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Participant</th>
                  <th className="px-3 py-2.5 font-medium">Manifestation / organisateur</th>
                  <th className="px-3 py-2.5 font-medium">Catégorie</th>
                  <th className="px-3 py-2.5 text-right font-medium">Base</th>
                  <th className="px-3 py-2.5 text-right font-medium">Négocié</th>
                  <th className="px-3 py-2.5 text-right font-medium">Écart</th>
                  <th className="px-3 py-2.5 font-medium">Statut</th>
                  <th className="px-2 py-2.5 text-center font-medium">Payé</th>
                  <th className="px-2 py-2.5 text-center font-medium">Présent</th>
                  <th className="px-2 py-2.5 text-center font-medium">Attestation</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <span className="font-medium" dir="auto">{r.name}</span>
                      <p className="text-xs text-muted-foreground">
                        {r.student ? <>Étudiant · matricule <span className="font-mono">{r.matricule}</span></> : r.institution}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">{r.reference}</p>
                    </td>
                    <td className="max-w-72 px-3 py-2.5">
                      <span className="line-clamp-2" dir="auto">{r.event}</span>
                      <p className="text-xs text-muted-foreground">{r.organizer}</p>
                    </td>
                    <td className="px-3 py-2.5">{r.category}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{da(r.basePrice)}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{da(r.negotiatedPrice)}</td>
                    <td className={cn('px-3 py-2.5 text-right whitespace-nowrap tabular-nums', r.priceDelta < 0 && 'text-brand-red', r.priceDelta > 0 && 'text-primary')}>{signed(r.priceDelta)}</td>
                    <td className="px-3 py-2.5 text-xs">
                      {r.status}
                      {r.failedPayments > 0 && <p className="text-muted-foreground">{r.failedPayments} échec(s) de paiement</p>}
                    </td>
                    <td className="px-2 py-2.5"><Yes ok={r.paid} label="Payé" /></td>
                    <td className="px-2 py-2.5"><Yes ok={r.present} label="Présent" /></td>
                    <td className="px-2 py-2.5"><Yes ok={r.certificate} label="Attestation" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  )
}
