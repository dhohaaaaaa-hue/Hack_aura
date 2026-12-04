import type { Metadata } from 'next'
import { PublicEventDetail } from '@/components/events/public-event-detail'
import { PublicShell } from '@/components/site/public-shell'
import { events } from '@/lib/mock-data'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const event = events.find((e) => e.id === id)
  return { title: event?.title ?? 'Manifestation', description: event?.description }
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <PublicShell>
      <PublicEventDetail id={id} />
    </PublicShell>
  )
}
