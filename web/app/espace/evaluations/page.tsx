'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Alert, Badge, Empty, PageTitle, Spinner } from '@/components/ui'
import { api, date, errorText } from '@/lib/api'
import type { SubmissionDto } from '@/lib/submissions'

export default function EvaluationsPage() {
  const [rows, setRows] = useState<SubmissionDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<SubmissionDto[]>('/reviews/mine').then(setRows, (e) => setError(errorText(e)))
  }, [])
  return (
    <>
      <PageTitle title="Mes évaluations" subtitle="Soumissions anonymisées qui vous sont assignées. Les auteurs ne connaîtront pas votre identité." />
      {error && <Alert tone="error">{error}</Alert>}
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty>Aucune soumission assignée.</Empty>
      ) : (
        <ul className="grid gap-3">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/espace/evaluations/${s.id}`} className="block rounded-xl border border-line bg-white p-4 shadow-sm hover:border-brand-600">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-brand-700">
                    {s.number} · {s.theme}
                  </span>
                  <span className="flex gap-2">
                    {s.assignment!.late && <Badge tone="red">En retard</Badge>}
                    <Badge tone={s.assignment!.status === 'DONE' ? 'green' : 'amber'}>{s.assignment!.status === 'DONE' ? 'Évaluée' : 'À évaluer'}</Badge>
                  </span>
                </div>
                <p className="mt-1 font-semibold">{s.title}</p>
                <p className="mt-1 text-sm text-muted">
                  {s.event.title} · à rendre avant le {date(s.assignment!.dueAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
