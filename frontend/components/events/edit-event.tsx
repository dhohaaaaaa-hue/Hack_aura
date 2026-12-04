'use client'

import { FileText } from 'lucide-react'
import { EventForm } from './event-form'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { Skeleton } from '@/components/ui/skeleton'
import type { ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'

export function EditEvent({ id }: { id: string }) {
  const { data: event, loading, error } = useApi<ScientificEvent>(`/events/${id}`)
  if (loading && !event) return <Skeleton className="h-96 w-full" />
  if (!event) return <EmptyState icon={FileText} title="Manifestation introuvable" description={error ?? 'Impossible de charger ce dossier.'} />
  if (!event.permissions?.canEdit)
    return <EmptyState icon={FileText} title="Modification impossible" description="Ce dossier est en cours de validation ou vous n’en êtes pas responsable." />
  const lastNegative = [...event.history].reverse().find((h) => h.action === 'Demande de correction' || h.action === 'Refus')
  return (
    <>
      <PageHeader title="Modifier la manifestation" description={event.title} />
      {(event.status === 'a_corriger' || event.status === 'refusee') && lastNegative?.comment && (
        <p className="rounded-lg border border-brand-red/30 bg-brand-red/5 p-4 text-sm leading-relaxed text-foreground">
          <strong className="text-brand-red">{event.status === 'refusee' ? 'Motif du refus :' : 'Corrections demandées :'}</strong> {lastNegative.comment}
        </p>
      )}
      <EventForm initial={event} />
    </>
  )
}
