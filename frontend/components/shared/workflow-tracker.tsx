import { Check, CornerUpLeft, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ScientificEvent } from '@/lib/types'

type StepState = 'done' | 'current' | 'todo' | 'rejected' | 'returned'

const steps = [
  { key: 'org', label: 'Organisateur', sub: 'Soumission du dossier' },
  { key: 'n2', label: 'Doyen (N2)', sub: 'Validation facultaire' },
  { key: 'n3', label: 'Rectorat (N3)', sub: 'Validation finale' },
  { key: 'ok', label: 'Manifestation validée', sub: 'Publication' },
] as const

function computeStates(event: Pick<ScientificEvent, 'status' | 'history'>): StepState[] {
  const last = [...event.history].reverse().find((h) => h.action === 'Refus' || h.action === 'Demande de correction')
  const levelIndex = last?.level === 'Rectorat (N3)' ? 2 : 1
  switch (event.status) {
    case 'brouillon':
      return ['current', 'todo', 'todo', 'todo']
    case 'attente_n2':
      return ['done', 'current', 'todo', 'todo']
    case 'validee_n2':
    case 'attente_n3':
      return ['done', 'done', 'current', 'todo']
    case 'validee':
      return ['done', 'done', 'done', 'done']
    case 'refusee':
      return steps.map((_, i) => (i < levelIndex ? 'done' : i === levelIndex ? 'rejected' : 'todo'))
    case 'a_corriger':
      return steps.map((_, i) => (i === 0 ? 'current' : i === levelIndex ? 'returned' : i < levelIndex ? 'done' : 'todo'))
  }
}

export function WorkflowTracker({ event, className }: { event: Pick<ScientificEvent, 'status' | 'history'>; className?: string }) {
  const states = computeStates(event)
  return (
    <ol className={cn('grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-0', className)} aria-label="Circuit de validation">
      {steps.map((step, i) => {
        const state = states[i]
        return (
          <li key={step.key} className="relative flex flex-col gap-2 md:pr-4">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold',
                  state === 'done' && 'border-primary bg-primary text-primary-foreground',
                  state === 'current' && 'border-primary bg-background text-primary ring-4 ring-primary/10',
                  state === 'todo' && 'border-border bg-background text-muted-foreground',
                  state === 'rejected' && 'border-brand-red bg-brand-red text-brand-red-foreground',
                  state === 'returned' && 'border-brand-red bg-background text-brand-red',
                )}
                aria-hidden
              >
                {state === 'done' ? (
                  <Check className="size-4" />
                ) : state === 'rejected' ? (
                  <X className="size-4" />
                ) : state === 'returned' ? (
                  <CornerUpLeft className="size-4" />
                ) : (
                  i + 1
                )}
              </span>
              {i < steps.length - 1 && (
                <span
                  className={cn('hidden h-0.5 flex-1 rounded-full md:block', states[i + 1] === 'todo' ? 'bg-border' : 'bg-primary')}
                  aria-hidden
                />
              )}
            </div>
            <div>
              <p className={cn('text-sm font-semibold', state === 'todo' ? 'text-muted-foreground' : 'text-foreground')}>
                {step.label}
              </p>
              <p className="text-xs text-muted-foreground">
                {state === 'rejected' ? 'Demande refusée' : state === 'returned' ? 'Correction demandée' : step.sub}
              </p>
            </div>
            <span className="sr-only">
              {state === 'done' ? 'Étape terminée' : state === 'current' ? 'Étape en cours' : state === 'rejected' ? 'Refusée' : state === 'returned' ? 'Renvoyée pour correction' : 'À venir'}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
