import { Hero } from '@/components/home/hero'
import { Announcements, CallToAction, Categories, HowItWorks, Laboratories, StatsBand } from '@/components/home/sections'
import { UpcomingEvents } from '@/components/home/upcoming-events'
import { PublicShell } from '@/components/site/public-shell'

export default function HomePage() {
  return (
    <PublicShell>
      <Hero />
      <UpcomingEvents />
      <StatsBand />
      <Categories />
      <HowItWorks />
      <Laboratories />
      <Announcements />
      <CallToAction />
    </PublicShell>
  )
}
