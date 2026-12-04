import { EditEvent } from '@/components/events/edit-event'

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <EditEvent id={id} />
}
