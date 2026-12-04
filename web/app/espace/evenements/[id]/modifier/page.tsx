'use client'

import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { EventForm } from '@/components/events/event-form'
import { Alert, PageTitle, Spinner } from '@/components/ui'
import { api, errorText } from '@/lib/api'
import type { EventDto } from '@/lib/events'

export default function EditEventPage() {
  const { id } = useParams<{ id: string }>()
  const [ev, setEv] = useState<EventDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<EventDto>(`/events/${id}`).then(setEv, (e) => setError(errorText(e)))
  }, [id])
  if (error) return <Alert tone="error">{error}</Alert>
  if (!ev) return <Spinner />
  if (!ev.permissions?.edit) return <Alert tone="error">Ce dossier ne peut plus être modifié.</Alert>
  return (
    <>
      <PageTitle title="Modifier la proposition" subtitle={ev.title} />
      {ev.rejectionReason && <Alert tone="error">Motif du refus : {ev.rejectionReason}</Alert>}
      <div className="mt-4">
        <EventForm event={ev} />
      </div>
    </>
  )
}
