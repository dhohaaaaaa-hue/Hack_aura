import { cn } from '@/lib/utils'
import {
  eventStatusMeta,
  paperStatusMeta,
  registrationStatusMeta,
  type Tone,
} from '@/lib/labels'
import type { EventStatus, PaperStatus, RegistrationStatus } from '@/lib/types'

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground border-border',
  pending: 'bg-navy/5 text-navy border-navy/15',
  progress: 'bg-primary/10 text-primary border-primary/20',
  success: 'bg-primary text-primary-foreground border-primary',
  danger: 'bg-brand-red text-brand-red-foreground border-brand-red',
  warning: 'bg-brand-red/10 text-brand-red border-brand-red/30',
}

const dotClasses: Record<Tone, string> = {
  neutral: 'bg-muted-foreground/60',
  pending: 'bg-navy/60',
  progress: 'bg-primary',
  success: 'bg-primary-foreground',
  danger: 'bg-brand-red-foreground',
  warning: 'bg-brand-red',
}

export function ToneBadge({ tone, label, className }: { tone: Tone; label: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        toneClasses[tone],
        className,
      )}
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', dotClasses[tone])} aria-hidden />
      {label}
    </span>
  )
}

export function EventStatusBadge({ status, className }: { status: EventStatus; className?: string }) {
  const m = eventStatusMeta[status]
  return <ToneBadge tone={m.tone} label={m.label} className={className} />
}

export function PaperStatusBadge({ status, className }: { status: PaperStatus; className?: string }) {
  const m = paperStatusMeta[status]
  return <ToneBadge tone={m.tone} label={m.label} className={className} />
}

export function RegistrationStatusBadge({ status, className }: { status: RegistrationStatus; className?: string }) {
  const m = registrationStatusMeta[status]
  return <ToneBadge tone={m.tone} label={m.label} className={className} />
}
