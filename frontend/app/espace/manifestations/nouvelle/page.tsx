import { EventForm } from '@/components/events/event-form'
import { PageHeader } from '@/components/shared/page-blocks'

export default function NewEventPage() {
  return (
    <>
      <PageHeader
        title="Nouvelle proposition de manifestation"
        description="Complétez les quatre étapes du dossier. Vous pouvez enregistrer un brouillon à tout moment."
      />
      <EventForm />
    </>
  )
}
