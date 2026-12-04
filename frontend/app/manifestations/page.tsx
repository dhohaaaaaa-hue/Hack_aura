import type { Metadata } from 'next'
import { PublicEventsList } from '@/components/events/public-events-list'
import { PublicShell } from '@/components/site/public-shell'
import { getMessages } from '@/lib/i18n-server'

export const metadata: Metadata = {
  title: 'Agenda des manifestations',
  description: 'Conférences, séminaires, workshops et journées d’étude validés de l’Université Badji Mokhtar – Annaba.',
}

export default async function EventsPage() {
  const { t } = await getMessages()
  return (
    <PublicShell>
      <section className="border-b bg-surface">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-12 md:px-6 md:py-16">
          <p className="text-sm font-semibold text-brand-red">{t.events.eyebrow}</p>
          <h1 className="text-3xl font-bold text-balance text-foreground md:text-5xl">{t.events.title}</h1>
          <p className="max-w-2xl leading-relaxed text-muted-foreground">
            {t.events.lead}
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-7xl px-4 py-10 md:px-6">
        <PublicEventsList />
      </div>
    </PublicShell>
  )
}
