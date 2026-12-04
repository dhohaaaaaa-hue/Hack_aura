'use client'

import { FileText } from 'lucide-react'
import { EventForm } from './event-form'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { useApp } from '@/lib/store'

export function EditEvent({ id }: { id: string }) {
  const { events } = useApp()
  const event = events.find((e) => e.id === id)
  if (!event) return <EmptyState icon={FileText} title="Manifestation introuvable" description="Impossible de charger ce dossier." />
  const lastComment = [...event.history].reverse().find((h) => h.action === 'Demande de correction')?.comment
  return (
    <>
      <PageHeader title="Modifier la manifestation" description={event.title} />
      {event.status === 'a_corriger' && lastComment && (
        <p className="rounded-lg border border-brand-red/30 bg-brand-red/5 p-4 text-sm leading-relaxed text-foreground">
          <strong className="text-brand-red">Corrections demandées :</strong> {lastComment}
        </p>
      )}
      <EventForm initial={event} />
    </>
  )
}
