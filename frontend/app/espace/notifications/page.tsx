'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

/** Libellé lisible du type de notification (le type technique reste stocké en base). */
function typeLabel(type?: string) {
  if (!type) return 'Information'
  if (type === 'event.submitted') return 'Validation demandée'
  if (type === 'event.submitted.info') return 'Pour information'
  if (type.startsWith('event.')) return 'Manifestation'
  if (type.startsWith('submission.') || type.startsWith('review.') || type.startsWith('assignment')) return 'Communication'
  if (type.startsWith('registration.') || type.startsWith('payment.')) return 'Inscription'
  if (type.startsWith('certificate.')) return 'Attestation'
  return 'Information'
}

export default function NotificationsPage() {
  const { notifications, markAllRead, markRead } = useApp()
  const [filter, setFilter] = useState<'toutes' | 'non_lues'>('toutes')
  const unread = notifications.filter((n) => !n.read).length
  const list = useMemo(() => (filter === 'non_lues' ? notifications.filter((n) => !n.read) : notifications), [filter, notifications])

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Toutes les notifications de votre compte, conservées sur la plateforme : manifestation concernée, date et état de lecture."
        actions={
          unread > 0 ? (
            <Button variant="outline" className="h-10" onClick={() => void markAllRead()}>
              <CheckCheck aria-hidden />
              Tout marquer comme lu
            </Button>
          ) : undefined
        }
      />
      <SectionCard
        title={`${notifications.length} notification(s)`}
        description={`${unread} non lue(s)`}
        actions={
          <div role="radiogroup" aria-label="Filtrer les notifications" className="flex gap-1 rounded-lg bg-muted p-1">
            {(['toutes', 'non_lues'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={filter === f}
                onClick={() => setFilter(f)}
                className={cn('h-8 rounded-md px-3 text-sm font-medium', filter === f ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {f === 'toutes' ? 'Toutes' : 'Non lues'}
              </button>
            ))}
          </div>
        }
      >
        {list.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={Bell} title="Aucune notification" description={filter === 'non_lues' ? 'Vous avez tout lu.' : 'Vous serez notifié ici des étapes de vos dossiers.'} />
          </div>
        ) : (
          <ul className="divide-y">
            {list.map((n) => (
              <li key={n.id} className={cn('flex gap-3 px-5 py-4', !n.read && 'bg-primary/5')}>
                <span className={cn('mt-2 size-2 shrink-0 rounded-full', n.read ? 'bg-border' : 'bg-primary')} aria-hidden />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-foreground">{n.title}</p>
                    <Badge variant="outline">{typeLabel(n.type)}</Badge>
                    {!n.read && <span className="sr-only">(non lue)</span>}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{n.body}</p>
                  <p className="text-xs text-muted-foreground">
                    {n.event && (
                      <>
                        Manifestation : <span className="font-medium text-foreground">{n.event.title}</span> ·{' '}
                      </>
                    )}
                    {n.createdAt ? new Date(n.createdAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : n.date}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {n.href && (
                      <Link href={n.href} onClick={() => !n.read && void markRead(n.id)} className="text-sm font-medium text-primary hover:underline">
                        Ouvrir
                      </Link>
                    )}
                    {!n.read && (
                      <button type="button" onClick={() => void markRead(n.id)} className="text-sm font-medium text-muted-foreground hover:text-foreground hover:underline">
                        Marquer comme lue
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  )
}
