import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RegisterForm } from '@/components/registration/register-form'
import { SiteHeader } from '@/components/site-header'
import { fmtDate, langOf, type Lang, type PublicEvent } from '@/lib/public'
import { serverGet } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ev = await serverGet<PublicEvent>(`/public/events/${(await params).slug}`)
  return { title: ev ? `Inscription — ${ev.title}` : 'Événement introuvable' }
}

export default async function RegistrationPage({ params, searchParams }: Props) {
  const { slug } = await params
  const lang: Lang = langOf((await searchParams).lang)
  const ev = await serverGet<PublicEvent>(`/public/events/${slug}`)
  if (!ev) notFound()
  const title = lang === 'en' && ev.titleEn ? ev.titleEn : ev.title
  const q = lang === 'fr' ? '' : `?lang=${lang}`
  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      <SiteHeader lang={lang} path={`/evenements/${slug}/inscription`} />
      <main id="contenu" className="mx-auto max-w-3xl px-4 py-8">
        <Link href={`/evenements/${slug}${q}`} className="text-sm font-semibold text-brand-700 hover:underline">
          ← {title}
        </Link>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{lang === 'en' ? 'Registration' : lang === 'ar' ? 'التسجيل' : 'Inscription'}</h1>
        <p className="mt-1 text-muted">
          {fmtDate(ev.startDate, lang)} · {ev.location}
        </p>
        {ev.links.registration ? (
          <RegisterForm slug={slug} fees={ev.fees} lang={lang} />
        ) : (
          <p className="mt-6 rounded-xl border border-line bg-white p-5">{lang === 'en' ? 'Registration is closed.' : lang === 'ar' ? 'التسجيلات مغلقة.' : 'Les inscriptions sont closes.'}</p>
        )}
      </main>
    </div>
  )
}
