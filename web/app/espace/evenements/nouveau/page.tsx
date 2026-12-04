'use client'

import { EventForm } from '@/components/events/event-form'
import { Alert, PageTitle } from '@/components/ui'
import { useSession } from '@/lib/session'

export default function NewEventPage() {
  const { me } = useSession()
  if (me && !me.permissions.canPropose) return <Alert tone="error">Seuls les enseignants (A2) et les directeurs de laboratoire (N4) proposent un événement.</Alert>
  return (
    <>
      <PageTitle title="Nouvelle proposition d’événement" subtitle="Enregistrez un brouillon à tout moment. La soumission transmet le dossier au doyen (N2), puis au rectorat (N3)." />
      <EventForm />
    </>
  )
}
