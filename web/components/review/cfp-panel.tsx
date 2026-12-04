'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, ButtonLink, Card, Field, inputClass } from '@/components/ui'
import { api, ApiError, errorText } from '@/lib/api'
import type { EventDto } from '@/lib/events'

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')

/** CO-01 : publication de l'appel (dates, format, nombre d'évaluateurs, critères pondérés). */
export function CfpPanel({ ev, onSaved }: { ev: EventDto; onSaved: () => void }) {
  const [open, setOpen] = useState(ev.cfp.open)
  const [format, setFormat] = useState(ev.cfp.format)
  const [deadline, setDeadline] = useState(toLocal(ev.cfp.submissionDeadline))
  const [reviewDeadline, setReviewDeadline] = useState(toLocal(ev.cfp.reviewDeadline))
  const [notification, setNotification] = useState(ev.cfp.notificationDate ?? '')
  const [registration, setRegistration] = useState(ev.cfp.registrationDeadline ?? '')
  const [n, setN] = useState(String(ev.cfp.reviewersPerSubmission))
  const [program, setProgram] = useState(ev.program)
  const [criteria, setCriteria] = useState(ev.criteria.length ? ev.criteria.map((c) => ({ label: c.label, weight: String(c.weight) })) : [{ label: 'Originalité', weight: '30' }, { label: 'Rigueur scientifique', weight: '30' }, { label: 'Pertinence', weight: '20' }, { label: 'Clarté', weight: '20' }])
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const sum = criteria.reduce((s, c) => s + (Number(c.weight) || 0), 0)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    if (sum !== 100) return setMsg({ tone: 'error', text: `La somme des poids doit faire 100 % (actuellement ${sum} %).` })
    try {
      await api(`/events/${ev.id}/cfp`, {
        method: 'PUT',
        body: {
          open,
          format,
          submissionDeadline: deadline ? new Date(deadline).toISOString() : undefined,
          reviewDeadline: reviewDeadline ? new Date(reviewDeadline).toISOString() : undefined,
          notificationDate: notification || null,
          registrationDeadline: registration || null,
          reviewersPerSubmission: Number(n),
          criteria: criteria.map((c) => ({ label: c.label, weight: Number(c.weight) })),
          program,
        },
      })
      setMsg({ tone: 'success', text: open ? 'Appel à communications publié.' : 'Paramètres enregistrés.' })
      onSaved()
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError && err.details?.length ? err.details.map((d) => d.message).join(' ') : errorText(err) })
    }
  }

  return (
    <Card title="Appel à communications et évaluation" description="Les soumissions sont refusées automatiquement après la date limite." actions={<ButtonLink href={`/espace/comite/${ev.id}`} variant="secondary">Tableau de bord du comité</ButtonLink>}>
      <form onSubmit={save} className="grid gap-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="size-4" /> Appel ouvert (visible sur la page publique)
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date limite de soumission" htmlFor="cfp-deadline">
            <input id="cfp-deadline" type="datetime-local" required className={inputClass} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
          <Field label="Date limite d’évaluation" htmlFor="cfp-review">
            <input id="cfp-review" type="datetime-local" required className={inputClass} value={reviewDeadline} onChange={(e) => setReviewDeadline(e.target.value)} />
          </Field>
          <Field label="Notification aux auteurs" htmlFor="cfp-notif">
            <input id="cfp-notif" type="date" className={inputClass} value={notification} onChange={(e) => setNotification(e.target.value)} />
          </Field>
          <Field label="Clôture des inscriptions" htmlFor="cfp-reg">
            <input id="cfp-reg" type="date" className={inputClass} value={registration} onChange={(e) => setRegistration(e.target.value)} />
          </Field>
          <Field label="Évaluateurs par soumission" htmlFor="cfp-n" hint="2 par défaut">
            <input id="cfp-n" type="number" min={1} max={5} className={inputClass} value={n} onChange={(e) => setN(e.target.value)} />
          </Field>
          <Field label="Format des soumissions" htmlFor="cfp-format">
            <input id="cfp-format" className={inputClass} value={format} onChange={(e) => setFormat(e.target.value)} />
          </Field>
        </div>
        <fieldset>
          <legend className="text-sm font-medium">
            Critères d’évaluation pondérés — total <span className={sum === 100 ? 'text-emerald-700' : 'text-red-700'}>{sum} %</span>
          </legend>
          <ul className="mt-2 grid gap-2">
            {criteria.map((c, i) => (
              <li key={i} className="flex gap-2">
                <input aria-label={`Critère ${i + 1}`} className={inputClass} value={c.label} onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input aria-label={`Poids du critère ${i + 1} (%)`} type="number" min={1} max={100} className={`${inputClass} w-24`} value={c.weight} onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, weight: e.target.value } : x)))} />
                <button type="button" className="rounded-md p-2 text-muted hover:text-red-700" aria-label={`Supprimer le critère ${i + 1}`} onClick={() => setCriteria(criteria.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="ghost" className="mt-2" onClick={() => setCriteria([...criteria, { label: '', weight: '0' }])}>
            <Plus className="size-4" aria-hidden /> Ajouter un critère
          </Button>
        </fieldset>
        <Field label="Programme (affiché sur la page publique)" htmlFor="cfp-program">
          <textarea id="cfp-program" rows={4} className={inputClass} value={program} onChange={(e) => setProgram(e.target.value)} />
        </Field>
        <div className="flex justify-end">
          <Button type="submit">{open ? 'Publier l’appel' : 'Enregistrer'}</Button>
        </div>
      </form>
    </Card>
  )
}
