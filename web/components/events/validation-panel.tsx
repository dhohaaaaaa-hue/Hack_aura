'use client'

import { useState } from 'react'
import { Alert, Button, Card, Field, inputClass } from '@/components/ui'
import { api, errorText, money } from '@/lib/api'
import type { EventDto } from '@/lib/events'

export function ValidationPanel({ ev, onDone }: { ev: EventDto; onDone: (e: EventDto) => void }) {
  const n3 = !!ev.permissions?.validateN3
  const [opinion, setOpinion] = useState('')
  const [score, setScore] = useState('')
  const [resources, setResources] = useState('')
  const [budget, setBudget] = useState(String(ev.budgetEstimated))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function decide(decision: 'APPROVED' | 'REJECTED') {
    if (opinion.trim().length < 10) return setError('Un avis motivé d’au moins 10 caractères est obligatoire.')
    if (decision === 'APPROVED' && !n3 && !score) return setError('Évaluez l’intérêt scientifique (1 à 5).')
    setBusy(true)
    setError(null)
    try {
      onDone(
        await api<EventDto>(`/events/${ev.id}/validations`, {
          body: { decision, opinion, ...(n3 ? { budgetAllocated: decision === 'APPROVED' ? Number(budget) : undefined } : { scientificValue: score ? Number(score) : undefined, resourcesNote: resources || undefined }) },
        }),
      )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={n3 ? 'Décision du rectorat (N3)' : 'Avis de la faculté (N2)'} description={n3 ? `Budget prévisionnel demandé : ${money(ev.budgetEstimated)}. Le code budgétaire est généré à la validation.` : 'Intérêt scientifique et ressources demandées.'} className="border-amber-300">
      <div className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        {!n3 && (
          <>
            <Field label="Intérêt scientifique" htmlFor="score">
              <select id="score" className={inputClass} value={score} onChange={(e) => setScore(e.target.value)}>
                <option value="">— Choisir —</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Avis sur les ressources demandées" htmlFor="resources" hint={ev.resources ? `Demandé : ${ev.resources}` : undefined}>
              <input id="resources" className={inputClass} value={resources} onChange={(e) => setResources(e.target.value)} />
            </Field>
          </>
        )}
        {n3 && (
          <Field label="Budget alloué (DA)" htmlFor="budget">
            <input id="budget" type="number" min={0} step={1000} className={inputClass} value={budget} onChange={(e) => setBudget(e.target.value)} />
          </Field>
        )}
        <Field label="Avis motivé (transmis à l’organisateur ; obligatoire en cas de refus)" htmlFor="opinion">
          <textarea id="opinion" rows={3} className={inputClass} value={opinion} onChange={(e) => setOpinion(e.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="danger" disabled={busy} onClick={() => decide('REJECTED')}>
            Refuser et renvoyer
          </Button>
          <Button disabled={busy} onClick={() => decide('APPROVED')}>
            {n3 ? 'Valider le budget' : 'Avis favorable'}
          </Button>
        </div>
      </div>
    </Card>
  )
}
