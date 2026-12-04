'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Alert, Badge, Card, PageTitle, Spinner, Stat, inputClass } from '@/components/ui'
import { api, date, errorText, money } from '@/lib/api'

interface Dashboard {
  scope: string
  faculties: Array<{ id: string; name: string }>
  kpis: Record<'events' | 'approved' | 'pending' | 'registrations' | 'paid' | 'present' | 'revenue' | 'students' | 'submissions' | 'accepted' | 'decided' | 'budgetEstimated' | 'budgetAllocated', number>
  byStatus: Array<{ key: string; label: string; count: number }>
  byType: Array<{ key: string; label: string; count: number }>
  perMonth: Array<{ month: string; registrations: number; paid: number }>
  events: Array<{ id: string; title: string; type: string; status: string; statusLabel: string; startDate: string; faculty: string; laboratory: string | null; organizer: string; budgetAllocated: number | null; registrations: number; paid: number; present: number; students: number; submissions: number }>
  teachers: Array<{ name: string; profile: string; events: number; approved: number; registrations: number }>
  validations: Array<{ at: string; level: 'N2' | 'N3'; decision: 'APPROVED' | 'REJECTED'; opinion: string; actor: string; event: string; eventId: string; budgetAllocated: number | null; budgetCode: string | null }>
  studentRegistrations: Array<{ name: string; institution: string; event: string; status: string; at: string; present: boolean }>
  history: Array<{ at: string; action: string; actor: string; event: string }>
}

const STATUS_TONE: Record<string, 'gray' | 'amber' | 'green' | 'red' | 'blue'> = { DRAFT: 'gray', PENDING_N2: 'amber', PENDING_N3: 'amber', APPROVED: 'green', REJECTED: 'red' }
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '—')
const monthLabel = (m: string) => new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`))

/** Barres horizontales, une seule série : la valeur est écrite à côté de chaque barre. */
function HBars({ rows, caption }: { rows: Array<{ label: string; count: number }>; caption: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <figure>
      <figcaption className="sr-only">{caption}</figcaption>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(0,10rem)_1fr_2rem] items-center gap-2 text-sm" title={`${r.label} : ${r.count}`}>
            <span className="truncate text-muted">{r.label}</span>
            <span className="h-3 rounded-e bg-surface">
              <span className="block h-3 rounded-e bg-brand-700" style={{ width: `${(r.count / max) * 100}%`, minWidth: r.count ? 4 : 0 }} />
            </span>
            <span className="text-end font-semibold tabular-nums">{r.count}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}

/** Colonnes mensuelles (une série) avec info-bulle au survol et tableau de données. */
function Months({ rows }: { rows: Dashboard['perMonth'] }) {
  const max = Math.max(1, ...rows.map((r) => r.registrations))
  return (
    <figure>
      <figcaption className="sr-only">Inscriptions par mois sur les six derniers mois</figcaption>
      <div className="flex h-40 items-end gap-2 border-b border-line">
        {rows.map((r) => (
          <div key={r.month} className="group relative flex h-full flex-1 flex-col justify-end" tabIndex={0} aria-label={`${monthLabel(r.month)} : ${r.registrations} inscriptions, ${r.paid} payées`}>
            <span className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white group-hover:block group-focus:block">
              {r.registrations} inscriptions · {r.paid} payées
            </span>
            {r.registrations > 0 && <span className="mb-1 text-center text-xs font-semibold tabular-nums">{r.registrations}</span>}
            <span className="mx-auto block w-full max-w-10 rounded-t bg-brand-700 group-hover:bg-brand-600" style={{ height: `${(r.registrations / max) * 80}%`, minHeight: r.registrations ? 4 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {rows.map((r) => (
          <span key={r.month} className="flex-1 text-center text-xs text-muted">
            {monthLabel(r.month)}
          </span>
        ))}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-brand-700">Voir les données</summary>
        <table className="mt-2 w-full text-start">
          <thead className="text-xs text-muted">
            <tr>
              <th className="text-start">Mois</th>
              <th className="text-end">Inscriptions</th>
              <th className="text-end">Payées</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month}>
                <td>{monthLabel(r.month)}</td>
                <td className="text-end tabular-nums">{r.registrations}</td>
                <td className="text-end tabular-nums">{r.paid}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

export default function DashboardPage() {
  const [facultyId, setFacultyId] = useState('')
  const [d, setD] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<Dashboard>('/dashboard', { query: { facultyId } }).then(setD, (e) => setError(errorText(e)))
  }, [facultyId])
  if (error) return <Alert tone="error">{error}</Alert>
  if (!d) return <Spinner />
  const k = d.kpis
  return (
    <>
      <PageTitle
        title="Tableau de bord"
        subtitle={`Pilotage des manifestations scientifiques — périmètre : ${d.scope}.`}
        actions={
          d.faculties.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <span className="font-semibold">Faculté</span>
              <select className={inputClass} value={facultyId} onChange={(e) => setFacultyId(e.target.value)}>
                <option value="">Toute l’université</option>
                {d.faculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Événements" value={k.events} hint={`${k.approved} validés · ${k.pending} en attente`} />
          <Stat label="Participants inscrits" value={k.registrations} hint={`${k.paid} payés · dont ${k.students} étudiants`} />
          <Stat label="Taux de présence" value={pct(k.present, k.paid)} hint={`${k.present} présents sur ${k.paid} payés`} />
          <Stat label="Recettes des inscriptions" value={money(k.revenue)} hint={`budget accordé ${money(k.budgetAllocated)}`} />
          <Stat label="Communications" value={k.submissions} hint={`${k.accepted} acceptées sur ${k.decided} décidées`} />
          <Stat label="Budget demandé" value={money(k.budgetEstimated)} hint={`accordé : ${pct(k.budgetAllocated, k.budgetEstimated)}`} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <Card title="Inscriptions par mois">
            <Months rows={d.perMonth} />
          </Card>
          <Card title="Dossiers par statut">
            <HBars rows={d.byStatus} caption="Nombre d’événements par statut de validation" />
          </Card>
          <Card title="Événements par type">
            <HBars rows={d.byType} caption="Nombre d’événements par type" />
          </Card>
        </div>

        <Card title="Événements" description="Organisateur, statut, inscriptions, présence et communications.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="py-2 text-start">Événement</th>
                  <th scope="col" className="py-2 pe-3 text-start">Organisateur</th>
                  <th scope="col" className="py-2 text-start">Statut</th>
                  <th scope="col" className="py-2 ps-3 text-end">Inscrits</th>
                  <th scope="col" className="py-2 ps-3 text-end">Payés</th>
                  <th scope="col" className="py-2 ps-3 text-end">Présents</th>
                  <th scope="col" className="py-2 ps-3 text-end">Étudiants</th>
                  <th scope="col" className="py-2 ps-3 text-end">Comm.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.events.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pe-3">
                      <Link href={`/espace/evenements/${e.id}`} className="font-semibold text-brand-700 hover:underline">
                        {e.title}
                      </Link>
                      <span className="block text-xs text-muted">
                        {e.type} · {date(e.startDate)} · {e.laboratory ?? e.faculty}
                      </span>
                    </td>
                    <td className="py-2 pe-3">{e.organizer}</td>
                    <td className="py-2">
                      <Badge tone={STATUS_TONE[e.status]}>{e.statusLabel}</Badge>
                    </td>
                    <td className="py-2 text-end tabular-nums">{e.registrations}</td>
                    <td className="py-2 text-end tabular-nums">{e.paid}</td>
                    <td className="py-2 text-end tabular-nums">{e.present}</td>
                    <td className="py-2 text-end tabular-nums">{e.students}</td>
                    <td className="py-2 text-end tabular-nums">{e.submissions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <Card title="Avis et décisions (N2 / N3)" description="Historique des échanges de validation.">
            <ul className="flex flex-col gap-3">
              {d.validations.map((v, i) => (
                <li key={i} className="rounded-lg bg-surface p-3 text-sm break-words">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={v.decision === 'APPROVED' ? 'green' : 'red'}>
                      {v.level} · {v.decision === 'APPROVED' ? 'favorable' : 'refus'}
                    </Badge>
                    <span className="font-semibold">{v.event}</span>
                  </div>
                  <p className="mt-1">« {v.opinion} »</p>
                  <p className="mt-1 text-xs text-muted">
                    {v.actor} · {date(v.at, true)}
                    {v.budgetAllocated != null && ` · budget accordé ${money(v.budgetAllocated)}`}
                    {v.budgetCode && ` · code ${v.budgetCode}`}
                  </p>
                </li>
              ))}
              {d.validations.length === 0 && <p className="text-sm text-muted">Aucune décision.</p>}
            </ul>
          </Card>
          <div className="flex flex-col gap-4">
            <Card title="Enseignants organisateurs">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="py-1 text-start">Enseignant</th>
                    <th scope="col" className="py-1 text-end">Événements</th>
                    <th scope="col" className="py-1 text-end">Validés</th>
                    <th scope="col" className="py-1 text-end">Inscrits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.teachers.map((t) => (
                    <tr key={t.name}>
                      <td className="py-1.5">{t.name}</td>
                      <td className="py-1.5 text-end tabular-nums">{t.events}</td>
                      <td className="py-1.5 text-end tabular-nums">{t.approved}</td>
                      <td className="py-1.5 text-end tabular-nums">{t.registrations}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title="Inscriptions d’étudiants" description="Dernières inscriptions en catégorie étudiant.">
              <ul className="divide-y divide-line text-sm">
                {d.studentRegistrations.map((s, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0">
                      <span className="font-semibold">{s.name}</span>
                      <span className="block truncate text-xs text-muted">{s.event}</span>
                    </span>
                    <span className="flex gap-1">
                      {s.present && <Badge tone="blue">Présent</Badge>}
                      <Badge tone={s.status === 'PAID' ? 'green' : 'amber'}>{s.status === 'PAID' ? 'Payée' : 'En attente'}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>

        <Card title="Historique" description="Dernières actions sur les dossiers du périmètre (horodatées).">
          <ol className="divide-y divide-line text-sm">
            {d.history.map((h, i) => (
              <li key={i} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
                <span className="w-40 shrink-0 text-xs text-muted">{date(h.at, true)}</span>
                <span>
                  <strong>{h.action}</strong> — {h.event} <span className="text-muted">({h.actor})</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  )
}
