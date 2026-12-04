'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Card, Empty, PageTitle, Spinner } from '@/components/ui'
import { api, date } from '@/lib/api'

interface N {
  id: string
  subject: string
  body: string
  link: string | null
  readAt: string | null
  createdAt: string
}

export default function NotificationsPage() {
  const [rows, setRows] = useState<N[] | null>(null)
  useEffect(() => {
    api<N[]>('/notifications').then((r) => {
      setRows(r)
      void api('/notifications/read', { method: 'POST' })
    })
  }, [])
  return (
    <>
      <PageTitle title="Notifications" subtitle="Les mêmes messages sont envoyés par e-mail." />
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty>Aucune notification.</Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((n) => (
            <Card key={n.id} title={n.subject} description={date(n.createdAt, true)} className={n.readAt ? '' : 'border-brand-600'}>
              <p className="text-sm whitespace-pre-line">{n.body}</p>
              {n.link && (
                <Link href={n.link} className="mt-2 inline-block text-sm font-semibold text-brand-700 underline">
                  Ouvrir
                </Link>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
