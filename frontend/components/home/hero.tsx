import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Check, Clock } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n-server'
import { cn } from '@/lib/utils'

const states = ['done', 'done', 'current'] as const

export async function Hero() {
  const { t } = await getMessages()
  const h = t.hero
  const pipeline = h.pipeline.map((label, i) => ({ label, state: states[i] }))
  return (
    <section className="relative overflow-hidden border-b">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 md:px-6 md:py-20 lg:grid-cols-[1.05fr_1fr] lg:py-24">
        <div className="flex flex-col gap-7">
          <div className="flex items-center gap-3">
            <span className="flex h-1.5 w-10 overflow-hidden rounded-full" aria-hidden>
              <span className="w-1/2 bg-primary" />
              <span className="w-1/2 bg-brand-red" />
            </span>
            <p className="text-sm font-semibold text-primary">{t.common.university}</p>
          </div>
          <h1 className="text-4xl leading-[1.08] font-extrabold text-balance text-foreground md:text-5xl lg:text-6xl">
            {h.title}
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-pretty text-muted-foreground">
            {h.lead}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href="/manifestations" className={cn(buttonVariants(), 'h-11 px-5 text-sm')}>
              {h.discover}
              <ArrowRight className="rtl:rotate-180" aria-hidden />
            </Link>
            <Link href="/espace/manifestations/nouvelle" className={cn(buttonVariants({ variant: 'outline' }), 'h-11 px-5 text-sm')}>
              {h.propose}
            </Link>
            <Link href="/connexion" className={cn(buttonVariants({ variant: 'ghost' }), 'h-11 px-5 text-sm text-primary')}>
              {t.common.signIn}
            </Link>
          </div>
        </div>

        <div className="relative">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border bg-muted shadow-lg">
            <Image
              src="/images/hero-conference.jpg"
              alt={h.imageAlt}
              fill
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="absolute -bottom-6 start-4 w-[min(20rem,calc(100%-2rem))] rounded-xl border bg-card p-4 shadow-lg md:-start-8">
            <p className="text-xs font-medium text-muted-foreground">{h.pipelineTitle}</p>
            <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-foreground">{h.pipelineEvent}</p>
            <ol className="mt-3 flex flex-col gap-2">
              {pipeline.map((s) => (
                <li key={s.label} className="flex items-center gap-2 text-sm">
                  {s.state === 'done' ? (
                    <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-3" aria-hidden />
                    </span>
                  ) : (
                    <span className="flex size-5 items-center justify-center rounded-full border-2 border-brand-red text-brand-red">
                      <Clock className="size-3" aria-hidden />
                    </span>
                  )}
                  <span className={s.state === 'done' ? 'text-foreground' : 'font-semibold text-brand-red'}>{s.label}</span>
                  <span className="ms-auto text-xs text-muted-foreground">{s.state === 'done' ? h.done : h.current}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  )
}
