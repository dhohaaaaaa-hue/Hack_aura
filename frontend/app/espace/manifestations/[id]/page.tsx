import { EventAdminDetail } from '@/components/events/event-admin-detail'

export default async function EventAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <EventAdminDetail id={id} />
}
