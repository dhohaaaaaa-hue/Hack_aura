import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Stepper({
  steps,
  current,
  stepLabel = (i, n) => `Étape ${i} sur ${n}`,
  ariaLabel = 'Progression du formulaire',
}: {
  steps: string[]
  current: number
  stepLabel?: (i: number, n: number) => string
  ariaLabel?: string
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-medium text-muted-foreground md:hidden">
        {stepLabel(current + 1, steps.length)} · <span className="text-foreground">{steps[current]}</span>
      </p>
      <ol className="flex items-center gap-2" aria-label={ariaLabel}>
        {steps.map((s, i) => {
          const done = i < current
          const active = i === current
          return (
            <li key={s} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  done && 'bg-primary text-primary-foreground',
                  active && 'bg-primary/10 text-primary ring-2 ring-primary',
                  !done && !active && 'bg-muted text-muted-foreground',
                )}
              >
                {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn('hidden text-sm font-medium md:block', active ? 'text-foreground' : 'text-muted-foreground')}>{s}</span>
              {i < steps.length - 1 && <span className={cn('h-0.5 flex-1 rounded-full', done ? 'bg-primary' : 'bg-border')} aria-hidden />}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
