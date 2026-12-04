'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { EventCard } from '@/components/events/event-card'
import { SectionHeading } from '@/components/home/section-heading'
import { useLocale } from '@/components/i18n/locale-provider'
import { buttonVariants } from '@/components/ui/button'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

export function UpcomingEvents() {
  const { events } = useApp()
  const { t } = useLocale()
  const upcoming = events
    .filter((e) => e.status === 'validee' && e.endDate >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 3)

  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-10 px-4 pt-24 pb-20 md:px-6">
      <SectionHeading
        eyebrow={t.home.upcomingEyebrow}
        title={t.home.upcomingTitle}
        description={t.home.upcomingText}
        action={
          <Link href="/manifestations" className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}>
            {t.home.seeAll}
            <ArrowRight className="rtl:rotate-180" aria-hidden />
          </Link>
        }
      />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {upcoming.map((e) => (
          <EventCard key={e.id} event={e} />
        ))}
      </div>
    </section>
  )
}
