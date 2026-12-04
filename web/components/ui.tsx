import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'

export const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

const variants = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-700/50',
  secondary: 'border border-line bg-white text-ink hover:bg-surface',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  ghost: 'text-brand-700 hover:bg-brand-50',
}

export function Button({ variant = 'primary', className, ...p }: ComponentProps<'button'> & { variant?: keyof typeof variants }) {
  return <button {...p} className={cx('inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition disabled:cursor-not-allowed', variants[variant], className)} />
}

export function ButtonLink({ variant = 'primary', className, ...p }: ComponentProps<typeof Link> & { variant?: keyof typeof variants }) {
  return <Link {...p} className={cx('inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition', variants[variant], className)} />
}

export function Card({ title, description, actions, children, className }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-xl border border-line bg-white p-5 shadow-sm', className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-base font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Field({ label, error, hint, children, htmlFor }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p className="text-xs font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export const inputClass = 'min-h-10 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-muted/70 aria-[invalid=true]:border-red-600'

const tones = {
  gray: 'bg-slate-100 text-slate-800',
  blue: 'bg-sky-100 text-sky-900',
  amber: 'bg-amber-100 text-amber-900',
  green: 'bg-emerald-100 text-emerald-900',
  red: 'bg-red-100 text-red-900',
  violet: 'bg-violet-100 text-violet-900',
}
export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>
}

export function Alert({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success'; children: ReactNode }) {
  const c = tone === 'error' ? 'border-red-200 bg-red-50 text-red-900' : tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-sky-200 bg-sky-50 text-sky-900'
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-lg border px-4 py-3 text-sm', c)}>
      {children}
    </div>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{children}</p>
}

export function Spinner() {
  return (
    <p className="py-10 text-center text-sm text-muted" role="status">
      Chargement…
    </p>
  )
}

/** Timeline des workflows (CDC § 5) : étapes franchies, en cours, à venir, horodatées. */
export function Timeline({ steps }: { steps: Array<{ label: string; state: 'done' | 'current' | 'todo' | 'rejected'; at?: string | null; detail?: ReactNode }> }) {
  return (
    <ol className="relative flex flex-col gap-4 border-l-2 border-line pl-6">
      {steps.map((s, i) => (
        <li key={i} className="relative">
          <span
            aria-hidden
            className={cx(
              'absolute -left-[33px] top-0.5 size-4 rounded-full border-2',
              s.state === 'done' && 'border-emerald-600 bg-emerald-600',
              s.state === 'current' && 'border-amber-500 bg-white',
              s.state === 'todo' && 'border-line bg-white',
              s.state === 'rejected' && 'border-red-700 bg-red-700',
            )}
          />
          <p className="text-sm font-semibold text-ink">
            {s.label}{' '}
            <span className="sr-only">({s.state === 'done' ? 'terminé' : s.state === 'current' ? 'en cours' : s.state === 'rejected' ? 'refusé' : 'à venir'})</span>
          </p>
          {s.at && <p className="text-xs text-muted">{s.at}</p>}
          {s.detail && <div className="mt-1 text-sm text-muted">{s.detail}</div>}
        </li>
      ))}
    </ol>
  )
}
