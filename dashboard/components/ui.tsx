import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cn('rounded-xl border bg-card p-5 shadow-xs', className)}>{children}</section>
}

export function CardTitle({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

export function Kpi({ label, value, sub, icon: Icon, tone = 'default' }: { label: string; value: string; sub?: string; icon?: LucideIcon; tone?: 'default' | 'warn' }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon && <Icon className={cn('size-4', tone === 'warn' ? 'text-brand-red' : 'text-primary')} aria-hidden />}
      </div>
      <p className="mt-2 font-heading text-xl font-bold tabular-nums whitespace-nowrap sm:text-2xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

export function PageHeader({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function Button({ className, variant = 'primary', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline' }) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
        variant === 'primary' ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'border bg-background hover:bg-muted',
        className,
      )}
    />
  )
}

/** Barre de progression vers un objectif. */
export function Meter({ label, value, target, format }: { label: string; value: number; target: number; format: (n: number) => string }) {
  const ratio = target > 0 ? Math.min(value / target, 1) : 0
  const percent = target > 0 ? Math.round((value / target) * 100) : null
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">
          {format(value)} / {format(target)} {percent != null && <span className="font-semibold text-foreground">· {percent} %</span>}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={value}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>
}

const STATUS_TONE: Record<string, string> = {
  validee: 'bg-primary/10 text-primary',
  refusee: 'bg-brand-red/10 text-brand-red',
  a_corriger: 'bg-amber-100 text-amber-800',
  attente_avis: 'bg-navy/10 text-navy',
  attente_n2: 'bg-navy/10 text-navy',
  attente_n3: 'bg-navy/10 text-navy',
  brouillon: 'bg-muted text-muted-foreground',
}
export function StatusPill({ status, label }: { status: string; label: string }) {
  return <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', STATUS_TONE[status] ?? 'bg-muted')}>{label}</span>
}
