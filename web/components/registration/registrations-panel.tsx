'use client'

import { Award, Download, Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Stat, inputClass } from '@/components/ui'
import { api, date, download, errorText, money } from '@/lib/api'

interface Row {
  id: string
  reference: string
  name: string
  email: string
  institution: string
  categoryLabel: string
  amount: number
  status: 'PENDING_PAYMENT' | 'PAID'
  statusLabel: string
  transaction: string | null
  paidAt: string | null
  checkedInAt: string | null
}
interface Stats {
  total: number
  paid: number
  pending: number
  present: number
  revenue: number
  byCategory: Record<'PRESENTER' | 'ATTENDEE' | 'STUDENT', { total: number; paid: number; present: number }>
}

/** Liste des inscrits (organisateur, ATS, N1–N3 en lecture) avec statistiques et export CSV (IN-06). */
export function RegistrationsPanel({ eventId, slug, canIssue = false }: { eventId: string; slug: string; canIssue?: boolean }) {
  const [data, setData] = useState<{ stats: Stats; items: Row[] } | null>(null)
  const [filters, setFilters] = useState({ q: '', status: '', category: '' })
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<string | null>(null)
  const load = useCallback(() => {
    api<{ stats: Stats; items: Row[] }>(`/events/${eventId}/registrations`, { query: filters }).then(setData, (e) => setError(errorText(e)))
  }, [eventId, filters])
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  const s = data?.stats
  return (
    <Card
      title="Inscriptions"
      description="Participants, paiements et présence."
      actions={
        <>
          {canIssue && (
            <Button
              onClick={() =>
                api<{ issued: number; alreadyIssued: number; present: number }>(`/events/${eventId}/certificates`, { method: 'POST' }).then(
                  (o) => setIssued(`${o.issued} attestation(s) délivrée(s) et envoyée(s) par e-mail ; ${o.alreadyIssued} déjà délivrée(s) ; ${o.present} présent(s).`),
                  (e) => setError(errorText(e)),
                )
              }
            >
              <Award className="size-4" aria-hidden /> Délivrer les attestations
            </Button>
          )}
          <Button variant="secondary" onClick={() => download(`/events/${eventId}/registrations?format=csv`, `inscrits-${slug}.csv`).catch((e) => setError(errorText(e)))}>
            <Download className="size-4" aria-hidden /> Export CSV
          </Button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {issued && <Alert tone="success">{issued}</Alert>}
      {s && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Inscrits" value={s.total} hint={`présentateurs ${s.byCategory.PRESENTER.total} · auditeurs ${s.byCategory.ATTENDEE.total} · étudiants ${s.byCategory.STUDENT.total}`} />
          <Stat label="Payées" value={s.paid} hint={`${s.pending} en attente`} />
          <Stat label="Recettes" value={money(s.revenue)} />
          <Stat label="Présents" value={`${s.present} / ${s.total}`} />
        </div>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_180px_180px]">
        <label className="relative">
          <span className="sr-only">Rechercher</span>
          <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" aria-hidden />
          <input className={`${inputClass} ps-9`} placeholder="Nom, e-mail, établissement, référence" value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))} />
        </label>
        <select aria-label="Statut" className={inputClass} value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
          <option value="">Tous les statuts</option>
          <option value="PAID">Payées</option>
          <option value="PENDING_PAYMENT">En attente de paiement</option>
        </select>
        <select aria-label="Catégorie" className={inputClass} value={filters.category} onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}>
          <option value="">Toutes les catégories</option>
          <option value="PRESENTER">Présentateurs</option>
          <option value="ATTENDEE">Auditeurs</option>
          <option value="STUDENT">Étudiants</option>
        </select>
      </div>
      {data && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Liste des inscrits</caption>
            <thead className="text-start text-xs uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="py-2 text-start">Participant</th>
                <th scope="col" className="py-2 text-start">Catégorie</th>
                <th scope="col" className="py-2 text-end">Montant</th>
                <th scope="col" className="py-2 text-start ps-3">Paiement</th>
                <th scope="col" className="py-2 text-start">Présence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((r) => (
                <tr key={r.id}>
                  <td className="py-2">
                    <span className="font-semibold">{r.name}</span>
                    <span className="block text-xs text-muted">
                      {r.institution} · <span className="font-mono">{r.reference}</span>
                    </span>
                  </td>
                  <td className="py-2">{r.categoryLabel}</td>
                  <td className="py-2 text-end whitespace-nowrap">{money(r.amount)}</td>
                  <td className="py-2 ps-3">
                    <Badge tone={r.status === 'PAID' ? 'green' : 'amber'}>{r.statusLabel}</Badge>
                    {r.paidAt && <span className="block text-xs text-muted">{date(r.paidAt)}</span>}
                  </td>
                  <td className="py-2">{r.checkedInAt ? <Badge tone="blue">Présent</Badge> : <span className="text-muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.items.length === 0 && <p className="py-4 text-center text-sm text-muted">Aucun inscrit ne correspond.</p>}
        </div>
      )}
    </Card>
  )
}
