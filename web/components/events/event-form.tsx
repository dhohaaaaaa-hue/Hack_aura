'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Alert, Button, Card, Field, inputClass } from '@/components/ui'
import { api, ApiError, errorText } from '@/lib/api'
import { CATEGORY_LABELS, EVENT_TYPES, type Category, type EventDto } from '@/lib/events'

interface FormState {
  type: string
  title: string
  titleEn: string
  description: string
  objectives: string
  resources: string
  location: string
  startDate: string
  endDate: string
  budgetEstimated: string
  themes: string
  fees: Record<Category, string>
}

const fromEvent = (e?: EventDto): FormState => ({
  type: e?.type ?? 'STUDY_DAY',
  title: e?.title ?? '',
  titleEn: e?.titleEn ?? '',
  description: e?.description ?? '',
  objectives: e?.objectives ?? '',
  resources: e?.resources ?? '',
  location: e?.location ?? '',
  startDate: e?.startDate ?? '',
  endDate: e?.endDate ?? '',
  budgetEstimated: e ? String(e.budgetEstimated) : '',
  themes: e ? e.themes.map((t) => t.name).join('\n') : '',
  fees: { PRESENTER: String(e?.fees.PRESENTER ?? ''), ATTENDEE: String(e?.fees.ATTENDEE ?? ''), STUDENT: String(e?.fees.STUDENT ?? '') },
})

/** Mêmes règles que le serveur, appliquées pendant la saisie (EV-01 : validation en temps réel). */
function validate(f: FormState) {
  const err: Record<string, string> = {}
  if (f.title.trim().length < 8) err.title = 'Le titre doit contenir au moins 8 caractères.'
  if (f.description.trim().length < 30) err.description = 'La présentation doit contenir au moins 30 caractères.'
  if (f.objectives.trim().length < 10) err.objectives = 'Précisez les objectifs (10 caractères minimum).'
  if (f.location.trim().length < 3) err.location = 'Indiquez le lieu.'
  if (!f.startDate) err.startDate = 'Date de début requise.'
  if (!f.endDate) err.endDate = 'Date de fin requise.'
  else if (f.startDate && f.endDate < f.startDate) err.endDate = 'La date de fin précède la date de début.'
  if (f.budgetEstimated === '' || Number(f.budgetEstimated) < 0 || Number.isNaN(Number(f.budgetEstimated))) err.budgetEstimated = 'Budget prévisionnel requis (en DA, positif).'
  if (!f.themes.split('\n').some((t) => t.trim().length >= 2)) err.themes = 'Au moins un thème.'
  for (const c of ['PRESENTER', 'ATTENDEE', 'STUDENT'] as const) {
    if (f.fees[c] === '' || Number(f.fees[c]) < 0 || Number.isNaN(Number(f.fees[c]))) err[`fees.${c}`] = 'Tarif requis (0 si gratuit).'
  }
  return err
}

export function EventForm({ event }: { event?: EventDto }) {
  const router = useRouter()
  const [f, setF] = useState<FormState>(() => fromEvent(event))
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null)
  const errors = useMemo(() => ({ ...validate(f), ...serverErrors }), [f, serverErrors])
  const show = (k: string) => (touched[k] ? errors[k] : undefined)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    setTouched((t) => ({ ...t, [k]: true }))
    setServerErrors((s) => {
      const n = { ...s }
      delete n[k as string]
      return n
    })
  }

  async function save(andSubmit: boolean) {
    setTouched(Object.fromEntries(Object.keys({ ...f, ...Object.fromEntries(['fees.PRESENTER', 'fees.ATTENDEE', 'fees.STUDENT'].map((k) => [k, 1])) }).map((k) => [k, true])))
    if (Object.keys(validate(f)).length) {
      setError('Certains champs sont à corriger.')
      return
    }
    setBusy(andSubmit ? 'submit' : 'draft')
    setError(null)
    const body = {
      type: f.type,
      title: f.title,
      titleEn: f.titleEn || null,
      description: f.description,
      objectives: f.objectives,
      resources: f.resources,
      location: f.location,
      startDate: f.startDate,
      endDate: f.endDate,
      budgetEstimated: Number(f.budgetEstimated),
      themes: f.themes.split('\n').map((t) => t.trim()).filter(Boolean),
      fees: { PRESENTER: Number(f.fees.PRESENTER), ATTENDEE: Number(f.fees.ATTENDEE), STUDENT: Number(f.fees.STUDENT) },
    }
    try {
      const saved = event ? await api<EventDto>(`/events/${event.id}`, { method: 'PUT', body }) : await api<EventDto>('/events', { body })
      if (andSubmit) await api(`/events/${saved.id}/submit`, { method: 'POST' })
      router.push(`/espace/evenements/${saved.id}?${andSubmit ? 'soumis=1' : 'enregistre=1'}`)
    } catch (e) {
      if (e instanceof ApiError && e.details) setServerErrors(Object.fromEntries(e.details.map((d) => [d.path, d.message])))
      setError(errorText(e))
      setBusy(null)
    }
  }

  const input = (k: keyof FormState, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={k} className={inputClass} value={f[k] as string} onChange={(e) => set(k, e.target.value as never)} onBlur={() => setTouched((t) => ({ ...t, [k]: true }))} aria-invalid={!!show(k)} {...props} />
  )
  const area = (k: keyof FormState, rows = 4) => (
    <textarea id={k} rows={rows} className={inputClass} value={f[k] as string} onChange={(e) => set(k, e.target.value as never)} onBlur={() => setTouched((t) => ({ ...t, [k]: true }))} aria-invalid={!!show(k)} />
  )

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void save(false)
      }}
      className="flex flex-col gap-5"
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Card title="1. L’événement">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Type d’événement" htmlFor="type">
            <select id="type" className={inputClass} value={f.type} onChange={(e) => set('type', e.target.value)}>
              {EVENT_TYPES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lieu" htmlFor="location" error={show('location')}>
            {input('location', { placeholder: 'Amphithéâtre, campus…' })}
          </Field>
          <div className="md:col-span-2">
            <Field label="Titre" htmlFor="title" error={show('title')}>
              {input('title')}
            </Field>
          </div>
          <div className="md:col-span-2">
            <Field label="Titre en anglais (conseillé pour une conférence internationale)" htmlFor="titleEn">
              {input('titleEn')}
            </Field>
          </div>
          <Field label="Date de début" htmlFor="startDate" error={show('startDate')}>
            {input('startDate', { type: 'date' })}
          </Field>
          <Field label="Date de fin" htmlFor="endDate" error={show('endDate')}>
            {input('endDate', { type: 'date', min: f.startDate || undefined })}
          </Field>
        </div>
      </Card>
      <Card title="2. Contenu scientifique">
        <div className="grid gap-4">
          <Field label="Présentation" htmlFor="description" error={show('description')}>
            {area('description', 5)}
          </Field>
          <Field label="Objectifs" htmlFor="objectives" error={show('objectives')}>
            {area('objectives')}
          </Field>
          <Field label="Thèmes (un par ligne)" htmlFor="themes" error={show('themes')}>
            {area('themes')}
          </Field>
        </div>
      </Card>
      <Card title="3. Ressources et budget">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Field label="Ressources demandées (salle, matériel, logistique)" htmlFor="resources">
              {area('resources', 3)}
            </Field>
          </div>
          <Field label="Budget prévisionnel (DA)" htmlFor="budgetEstimated" error={show('budgetEstimated')}>
            {input('budgetEstimated', { type: 'number', min: 0, step: 1000, inputMode: 'numeric' })}
          </Field>
        </div>
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">Droits d’inscription par catégorie (DA)</legend>
          <div className="mt-2 grid gap-4 sm:grid-cols-3">
            {(['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((c) => (
              <Field key={c} label={CATEGORY_LABELS[c]} htmlFor={`fee-${c}`} error={touched[`fees.${c}`] ? errors[`fees.${c}`] : undefined}>
                <input
                  id={`fee-${c}`}
                  type="number"
                  min={0}
                  step={100}
                  inputMode="numeric"
                  className={inputClass}
                  value={f.fees[c]}
                  onChange={(e) => {
                    setF((p) => ({ ...p, fees: { ...p.fees, [c]: e.target.value } }))
                    setTouched((t) => ({ ...t, [`fees.${c}`]: true }))
                  }}
                />
              </Field>
            ))}
          </div>
        </fieldset>
      </Card>
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="submit" variant="secondary" disabled={!!busy}>
          {busy === 'draft' ? 'Enregistrement…' : 'Enregistrer le brouillon'}
        </Button>
        <Button type="button" onClick={() => save(true)} disabled={!!busy}>
          {busy === 'submit' ? 'Envoi…' : 'Soumettre au doyen (N2)'}
        </Button>
      </div>
    </form>
  )
}
