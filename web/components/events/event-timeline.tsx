import { Timeline } from '@/components/ui'
import { date, money } from '@/lib/api'
import type { EventDto } from '@/lib/events'

/** W1 : proposition → avis N2 → validation N3 → publication, chaque étape horodatée. */
export function EventTimeline({ ev }: { ev: EventDto }) {
  const steps: Parameters<typeof Timeline>[0]['steps'] = [{ label: 'Brouillon créé', state: 'done', at: date(ev.timeline.createdAt, true) }]
  for (const v of ev.timeline.validations) {
    const who = v.level === 'N2' ? 'Faculté (N2)' : 'Rectorat (N3)'
    steps.push({
      label: `${who} — ${v.decision === 'APPROVED' ? (v.level === 'N2' ? 'avis favorable' : 'budget validé') : 'refus'}`,
      state: v.decision === 'APPROVED' ? 'done' : 'rejected',
      at: `${date(v.at, true)} · ${v.actor}`,
      detail: (
        <>
          <p>« {v.opinion} »</p>
          {v.scientificValue && <p>Intérêt scientifique : {v.scientificValue}/5</p>}
          {v.resourcesNote && <p>Ressources : {v.resourcesNote}</p>}
          {v.budgetAllocated !== null && (
            <p>
              Budget alloué : {money(v.budgetAllocated)} · code {v.budgetCode}
            </p>
          )}
        </>
      ),
    })
  }
  if (ev.status === 'DRAFT') steps.push({ label: 'Soumission au doyen (N2)', state: 'current' }, { label: 'Validation du rectorat (N3)', state: 'todo' }, { label: 'Publication de la page publique', state: 'todo' })
  if (ev.status === 'REJECTED') steps.push({ label: 'Correction et nouvelle soumission par l’organisateur', state: 'current' })
  if (ev.status === 'PENDING_N2') steps.push({ label: 'Avis du doyen (N2)', state: 'current', at: ev.timeline.submittedAt ? `Reçu le ${date(ev.timeline.submittedAt, true)}` : null }, { label: 'Validation du rectorat (N3)', state: 'todo' }, { label: 'Publication de la page publique', state: 'todo' })
  if (ev.status === 'PENDING_N3') steps.push({ label: 'Validation du rectorat (N3)', state: 'current' }, { label: 'Publication de la page publique', state: 'todo' })
  if (ev.status === 'APPROVED') steps.push({ label: 'Page publique publiée', state: 'done', at: date(ev.timeline.publishedAt, true) })
  return <Timeline steps={steps} />
}
