import { EventCard } from '@/components/public/event-card'
import { SiteHeader } from '@/components/site-header'
import { langOf, T, type PublicEvent } from '@/lib/public'
import { serverGet } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

export default async function Home({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = langOf((await searchParams).lang)
  const t = T[lang]
  const events = (await serverGet<PublicEvent[]>('/public/events?upcoming=true')) ?? []
  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      <SiteHeader lang={lang} path="/" />
      <main id="contenu">
        <section className="bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 text-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
            <h1 className="max-w-3xl text-3xl font-bold leading-tight sm:text-5xl">{t.heroTitle}</h1>
            <p className="mt-4 max-w-2xl text-base text-brand-100 sm:text-lg">{t.heroText}</p>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-10">
          <h2 className="text-xl font-bold">{t.upcoming}</h2>
          {events.length ? (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((e) => (
                <EventCard key={e.id} ev={e} lang={lang} />
              ))}
            </div>
          ) : (
            <p className="mt-5 text-muted">{t.none}</p>
          )}
        </section>
      </main>
    </div>
  )
}
