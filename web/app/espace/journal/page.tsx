'use client'

import { useEffect, useState } from 'react'
import { Alert, Card, Empty, PageTitle, Spinner } from '@/components/ui'
import { api, date, errorText } from '@/lib/api'

interface Row {
  id: string
  at: string
  action: string
  entity: string
  entityId: string
  actor: string
  data: unknown
}

export default function JournalPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<Row[]>('/activity', { query: { take: 200 } }).then(setRows, (e) => setError(errorText(e)))
  }, [])
  return (
    <>
      <PageTitle title="Journal des actions" subtitle="Chaque validation, décision, paiement et présence est horodaté." />
      {error && <Alert tone="error">{error}</Alert>}
      {!rows && !error && <Spinner />}
      {rows && (
        <Card>
          {rows.length === 0 ? (
            <Empty>Aucune action enregistrée.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-muted">
                  <tr>
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Auteur</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2">Objet</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-line">
                      <td className="py-2 pr-4 whitespace-nowrap">{date(r.at, true)}</td>
                      <td className="py-2 pr-4">{r.actor}</td>
                      <td className="py-2 pr-4 font-mono text-xs">{r.action}</td>
                      <td className="py-2 text-xs text-muted">
                        {r.entity} · {r.entityId.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  )
}
