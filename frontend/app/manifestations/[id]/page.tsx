import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PublicEventDetail } from '@/components/events/public-event-detail'
import { PublicShell } from '@/components/site/public-shell'
import { serverFetch } from '@/lib/server-api'
import type { ScientificEvent } from '@/lib/types'
import { eventCover } from '@/lib/event-covers'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const event = await serverFetch<ScientificEvent>(`/public/events/${encodeURIComponent(id)}`)
  if (!event) return { title: 'Manifestation' }
  return {
    title: event.title,
    description: event.description.slice(0, 200),
    openGraph: { title: event.title, description: event.description.slice(0, 200), type: 'website', images: [eventCover(event)] },
    alternates: event.titleEn ? { languages: { en: `/manifestations/${event.slug}?lang=en` } } : undefined,
  }
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <PublicShell>
      <Suspense>
        <PublicEventDetail id={id} />
      </Suspense>
    </PublicShell>
  )
}
