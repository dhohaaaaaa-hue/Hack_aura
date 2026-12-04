import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-4 md:flex-row md:items-end md:justify-between', className)}>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-balance text-foreground md:text-3xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = 'primary',
}: {
  label: string
  value: string | number
  hint?: string
  icon: LucideIcon
  accent?: 'primary' | 'red' | 'navy'
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <span
          className={cn(
            'flex size-9 items-center justify-center rounded-lg',
            accent === 'primary' && 'bg-primary/10 text-primary',
            accent === 'red' && 'bg-brand-red/10 text-brand-red',
            accent === 'navy' && 'bg-navy/5 text-navy',
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="font-heading text-2xl font-bold text-foreground tabular-nums">{value}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-surface px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-background text-muted-foreground shadow-xs">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="flex flex-col gap-1">
        <p className="font-heading font-semibold text-foreground">{title}</p>
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: string
  description?: string
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('flex flex-col rounded-xl border bg-card shadow-xs', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
          <div className="flex flex-col gap-0.5">
            {title && <h2 className="text-base font-semibold text-foreground">{title}</h2>}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className="flex flex-col p-5">{children}</div>
    </section>
  )
}

export function DemoNotice({ children, label = 'Démo' }: { children: React.ReactNode; label?: string }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-navy/10 bg-navy/5 px-3 py-2 text-xs leading-relaxed text-navy">
      <span className="mt-0.5 rounded bg-navy px-1.5 py-px text-[10px] font-bold tracking-wide text-navy-foreground uppercase">
        {label}
      </span>
      <span>{children}</span>
    </p>
  )
}
