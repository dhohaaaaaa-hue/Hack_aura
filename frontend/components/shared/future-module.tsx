import type { LucideIcon } from 'lucide-react'
import { PageHeader } from './page-blocks'

export function FutureModule({ icon: Icon, title, description, features }: { icon: LucideIcon; title: string; description: string; features: string[] }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <section className="flex flex-col gap-8 rounded-xl border border-dashed bg-card p-6 md:p-10">
        <div className="flex flex-col items-start gap-4 md:flex-row md:items-center">
          <span className="flex size-14 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Icon className="size-6" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <span className="w-fit rounded-full border border-navy/15 bg-navy/5 px-2.5 py-0.5 text-xs font-semibold text-navy">Module optionnel · évolution future</span>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Ce module n’est pas encore disponible. L’interface ci-dessous présente le périmètre fonctionnel envisagé.
            </p>
          </div>
        </div>
        <ul className="grid gap-3 md:grid-cols-2">
          {features.map((f) => (
            <li key={f} className="flex items-start gap-3 rounded-lg bg-surface p-4 text-sm text-muted-foreground">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden />
              {f}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
