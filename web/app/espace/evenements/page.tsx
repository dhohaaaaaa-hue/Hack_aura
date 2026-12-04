'use client'

import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EventList } from '@/components/events/event-list'
import { Alert, ButtonLink, PageTitle, Spinner } from '@/components/ui'
import { api, errorText } from '@/lib/api'
import type { EventDto } from '@/lib/events'
import { useSession } from '@/lib/session'

export default function EventsPage() {
  const { me } = useSession()
  const [events, setEvents] = useState<EventDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<EventDto[]>('/events').then(setEvents, (e) => setError(errorText(e)))
  }, [])
  return (
    <>
      <PageTitle
        title="Événements"
        subtitle="Propositions, dossiers en validation et événements validés auxquels vous avez accès."
        actions={
          me?.permissions.canPropose && (
            <ButtonLink href="/espace/evenements/nouveau">
              <Plus className="size-4" aria-hidden /> Nouvelle proposition
            </ButtonLink>
          )
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      {!events && !error ? <Spinner /> : events && <EventList events={events} empty="Aucun événement pour l’instant." />}
    </>
  )
}
