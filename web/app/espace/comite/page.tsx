'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Empty, PageTitle, Spinner } from '@/components/ui'
import { api, date } from '@/lib/api'

interface Row {
  id: string
  title: string
  organizer: string
  submissions: number
  submissionDeadline: string | null
  reviewDeadline: string | null
}

export default function CommitteeHome() {
  const [rows, setRows] = useState<Row[] | null>(null)
  useEffect(() => {
    api<Row[]>('/committee/events').then(setRows)
  }, [])
  return (
    <>
      <PageTitle title="Comité scientifique" subtitle="Événements dont vous présidez le comité ou que vous organisez." />
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty>Aucun comité à piloter.</Empty>
      ) : (
        <ul className="grid gap-3">
          {rows.map((e) => (
            <li key={e.id}>
              <Link href={`/espace/comite/${e.id}`} className="block rounded-xl border border-line bg-white p-4 shadow-sm hover:border-brand-600">
                <p className="font-semibold">{e.title}</p>
                <p className="mt-1 text-sm text-muted">
                  {e.submissions} soumission(s) · clôture {date(e.submissionDeadline)} · évaluations avant le {date(e.reviewDeadline)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
