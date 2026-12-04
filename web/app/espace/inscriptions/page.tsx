'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Alert, Badge, Card, Empty, PageTitle, Spinner } from '@/components/ui'
import { api, date, errorText, money } from '@/lib/api'
import type { PublicEvent } from '@/lib/public'
import type { RegistrationDto } from '@/lib/registrations'

export default function MyRegistrations() {
  const [rows, setRows] = useState<RegistrationDto[] | null>(null)
  const [open, setOpen] = useState<PublicEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<RegistrationDto[]>('/registrations/mine').then(setRows, (e) => setError(errorText(e)))
    api<PublicEvent[]>('/public/events', { query: { upcoming: 'true' } }).then((r) => setOpen(r.filter((e) => e.links.registration)))
  }, [])
  const mine = new Set(rows?.map((r) => r.event.slug))
  const others = open.filter((e) => !mine.has(e.slug))
  return (
    <>
      <PageTitle title="Mes inscriptions" subtitle="Paiement, reçu, badge et attestation de chaque événement." />
      {error && <Alert tone="error">{error}</Alert>}
      {others.length > 0 && (
        <Card title="Inscriptions ouvertes" className="mb-4">
          <ul className="grid gap-2">
            {others.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                <span className="text-sm font-medium">{e.title}</span>
                <Link href={e.links.registration!} className="text-sm font-semibold text-brand-700 underline">
                  S’inscrire
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty>Aucune inscription pour l’instant.</Empty>
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/inscription/${r.id}`} className="block rounded-xl border border-line bg-white p-4 shadow-sm hover:border-brand-600">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-brand-700">{r.reference}</span>
                  <Badge tone={r.status === 'PAID' ? 'green' : 'amber'}>{r.statusLabel}</Badge>
                </div>
                <p className="mt-1 font-semibold">{r.event.title}</p>
                <p className="mt-1 text-sm text-muted">
                  {r.categoryLabel} · {money(r.amount)} · inscrit le {date(r.createdAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
