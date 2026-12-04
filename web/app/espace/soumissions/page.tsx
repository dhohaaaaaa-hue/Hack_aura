'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Alert, Badge, Card, Empty, PageTitle, Spinner } from '@/components/ui'
import { api, date, errorText } from '@/lib/api'
import type { PublicEvent } from '@/lib/public'
import { SUB_STATUS, type SubmissionDto } from '@/lib/submissions'

export default function MySubmissions() {
  const [subs, setSubs] = useState<SubmissionDto[] | null>(null)
  const [open, setOpen] = useState<PublicEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<SubmissionDto[]>('/submissions/mine').then(setSubs, (e) => setError(errorText(e)))
    api<PublicEvent[]>('/public/events', { query: { upcoming: 'true' } }).then((r) => setOpen(r.filter((e) => e.cfp.open)))
  }, [])
  return (
    <>
      <PageTitle title="Mes soumissions" subtitle="Suivez l’évaluation de vos communications." />
      {error && <Alert tone="error">{error}</Alert>}
      {open.length > 0 && (
        <Card title="Appels à communications ouverts" className="mb-4">
          <ul className="grid gap-2">
            {open.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                <span className="text-sm font-medium">{e.title}</span>
                <Link href={`/espace/soumissions/nouvelle?evenement=${e.slug}`} className="text-sm font-semibold text-brand-700 underline">
                  Soumettre
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!subs ? (
        <Spinner />
      ) : subs.length === 0 ? (
        <Empty>Aucune soumission pour l’instant.</Empty>
      ) : (
        <ul className="grid gap-3">
          {subs.map((s) => (
            <li key={s.id}>
              <Link href={`/espace/soumissions/${s.id}`} className="block rounded-xl border border-line bg-white p-4 shadow-sm hover:border-brand-600">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-brand-700">{s.number}</span>
                  <Badge tone={SUB_STATUS[s.status!].tone}>{SUB_STATUS[s.status!].label}</Badge>
                </div>
                <p className="mt-1 font-semibold">{s.title}</p>
                <p className="mt-1 text-sm text-muted">
                  {s.event.title} · déposée le {date(s.createdAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
