'use client'

import { useEffect, useState } from 'react'
import { EventList } from '@/components/events/event-list'
import { Alert, PageTitle, Spinner } from '@/components/ui'
import { api, errorText } from '@/lib/api'
import type { EventDto } from '@/lib/events'
import { useSession } from '@/lib/session'

export default function ValidationsPage() {
  const { me } = useSession()
  const [events, setEvents] = useState<EventDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<EventDto[]>('/validations/pending').then(setEvents, (e) => setError(errorText(e)))
  }, [])
  const level = me?.permissions.validateN3 ? 'rectorat (N3) : budget alloué et code budgétaire' : 'faculté (N2) : intérêt scientifique et ressources'
  return (
    <>
      <PageTitle title="Dossiers à valider" subtitle={`Décision du ${level}.`} />
      {error && <Alert tone="error">{error}</Alert>}
      {!events && !error ? <Spinner /> : events && <EventList events={events} empty="Aucun dossier n’attend votre décision." />}
    </>
  )
}
