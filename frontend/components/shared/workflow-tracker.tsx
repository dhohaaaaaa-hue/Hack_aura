import { Check, CornerUpLeft, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ScientificEvent } from '@/lib/types'

type StepState = 'done' | 'current' | 'todo' | 'rejected' | 'returned' | 'skipped'

const steps = [
  { key: 'org', label: 'Organisateur', sub: 'Soumission du dossier' },
  { key: 'lab', label: 'Directeur de laboratoire', sub: 'Avis officiel (PDF)' },
  { key: 'n2', label: 'Doyen', sub: 'Acceptation de la demande' },
  { key: 'n3', label: 'Rectorat', sub: 'Validation finale' },
  { key: 'ok', label: 'Manifestation validée', sub: 'Publication' },
] as const

function computeStates(event: Pick<ScientificEvent, 'status' | 'history'>): StepState[] {
  const last = [...event.history].reverse().find((h) => h.action === 'Refus' || h.action === 'Demande de correction')
  const levelIndex = last?.level === 'Rectorat' ? 3 : 2
  // Sans avis de laboratoire (pas de laboratoire de l'université, ou directeur auteur de la proposition), l'étape est sautée.
  const lab: StepState = event.history.some((h) => h.level === 'Directeur de laboratoire' && h.action === 'Avis') ? 'done' : 'skipped'
  switch (event.status) {
    case 'brouillon':
      return ['current', 'todo', 'todo', 'todo', 'todo']
    case 'attente_avis':
      return ['done', 'current', 'todo', 'todo', 'todo']
    case 'attente_n2':
      return ['done', lab, 'current', 'todo', 'todo']
    case 'validee_n2':
    case 'attente_n3':
      return ['done', lab, 'done', 'current', 'todo']
    case 'validee':
      return ['done', lab, 'done', 'done', 'done']
    case 'refusee':
      return steps.map((_, i) => (i === 1 ? lab : i < levelIndex ? 'done' : i === levelIndex ? 'rejected' : 'todo'))
    case 'a_corriger':
      return steps.map((_, i) => (i === 0 ? 'current' : i === 1 ? lab : i === levelIndex ? 'returned' : i < levelIndex ? 'done' : 'todo'))
  }
}

export function WorkflowTracker({ event, className }: { event: Pick<ScientificEvent, 'status' | 'history'>; className?: string }) {
  const states = computeStates(event)
  return (
    <ol className={cn('grid grid-cols-2 gap-4 md:grid-cols-5 md:gap-0', className)} aria-label="Circuit de validation">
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
                  (state === 'todo' || state === 'skipped') && 'border-border bg-background text-muted-foreground',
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
                  className={cn('hidden h-0.5 flex-1 rounded-full md:block', states[i + 1] === 'todo' || (states[i + 1] === 'skipped' && states[i + 2] === 'todo') ? 'bg-border' : 'bg-primary')}
                  aria-hidden
                />
              )}
            </div>
            <div>
              <p className={cn('text-sm font-semibold', state === 'todo' || state === 'skipped' ? 'text-muted-foreground' : 'text-foreground')}>
                {step.label}
              </p>
              <p className="text-xs text-muted-foreground">
                {state === 'rejected' ? 'Demande refusée' : state === 'returned' ? 'Correction demandée' : state === 'skipped' ? 'Sans objet pour ce dossier' : step.sub}
              </p>
            </div>
            <span className="sr-only">
              {state === 'done' ? 'Étape terminée' : state === 'current' ? 'Étape en cours' : state === 'rejected' ? 'Refusée' : state === 'returned' ? 'Renvoyée pour correction' : state === 'skipped' ? 'Étape sans objet' : 'À venir'}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
