'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, FileUp, Loader2, Paperclip, Save, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { SimpleSelect } from '@/components/shared/simple-select'
import { Stepper } from '@/components/shared/stepper'
import { TagInput } from '@/components/shared/tag-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { apiFetch, errorMessage } from '@/lib/api'
import { categoryLabels, formatDate, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { EventType, Laboratory, ParticipantCategory, ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'

type Referential = { laboratories: Array<Laboratory & { id: string; facultyId: string }> }
const feeCategories: ParticipantCategory[] = ['communicant', 'auditeur', 'etudiant', 'personnel']
/** Option « Autre (écrire) » du laboratoire organisateur */
const OTHER_LAB = '__autre__'

const types: EventType[] = ['Conférence internationale', 'Conférence nationale', 'Séminaire', 'Workshop', 'Journée d’étude', 'Symposium', 'Compétition scientifique']
const steps = ['Informations générales', 'Organisation', 'Budget & documents', 'Récapitulatif']

type FormState = {
  title: string
  type: string
  description: string
  objectives: string
  themes: string[]
  laboratory: string
  laboratoryOther: string
  responsible: string
  startDate: string
  endDate: string
  endTime: string
  location: string
  submissionDeadline: string
  budget: string
  documents: string[]
  files: File[]
  fees: Record<ParticipantCategory, string>
  /** Bornes du tarif négociable (vides : tarif fixe) */
  feeMin: Record<ParticipantCategory, string>
  feeMax: Record<ParticipantCategory, string>
}

function fromEvent(e?: ScientificEvent): FormState {
  return {
    title: e?.title ?? '',
    type: e?.type ?? '',
    description: e?.description ?? '',
    objectives: e?.objectives.join('\n') ?? '',
    themes: e?.themes ?? [],
    laboratory: e?.laboratoryId ?? (e?.laboratoryOther ? OTHER_LAB : ''),
    laboratoryOther: e?.laboratoryOther ?? '',
    responsible: e?.responsible ?? '',
    startDate: e?.startDate ?? '',
    endDate: e?.endDate ?? '',
    endTime: e?.endTime ?? '18:00',
    location: e?.location ?? '',
    submissionDeadline: e?.submissionDeadline ?? '',
    budget: e ? String(e.budget) : '',
    documents: e?.documents ?? [],
    files: [],
    fees: Object.fromEntries(
      feeCategories.map((c) => [c, String(e?.fees?.[c] ?? { communicant: 8000, auditeur: 4000, etudiant: 2000, personnel: 3000 }[c])]),
    ) as Record<ParticipantCategory, string>,
    feeMin: Object.fromEntries(feeCategories.map((c) => [c, boundOf(e, c, 'min')])) as Record<ParticipantCategory, string>,
    feeMax: Object.fromEntries(feeCategories.map((c) => [c, boundOf(e, c, 'max')])) as Record<ParticipantCategory, string>,
  }
}

function boundOf(e: ScientificEvent | undefined, c: ParticipantCategory, k: 'min' | 'max') {
  const b = e?.feeBounds?.[c]
  return b && b.negotiable ? String(b[k]) : ''
}

const isStep10 = (v: string) => /^\d+$/.test(v) && Number(v) % 10 === 0

function validate(step: number, f: FormState) {
  const err: Partial<Record<keyof FormState, string>> = {}
  if (step === 0) {
    if (f.title.trim().length < 10) err.title = 'Le titre doit contenir au moins 10 caractères.'
    if (!f.type) err.type = 'Sélectionnez un type de manifestation.'
    if (f.description.trim().length < 40) err.description = 'Décrivez la manifestation (40 caractères minimum).'
    if (!f.objectives.trim()) err.objectives = 'Indiquez au moins un objectif scientifique.'
    if (f.themes.length === 0) err.themes = 'Ajoutez au moins une thématique.'
  }
  if (step === 1) {
    if (!f.laboratory) err.laboratory = 'Sélectionnez le laboratoire organisateur.'
    if (f.laboratory === OTHER_LAB && f.laboratoryOther.trim().length < 3) err.laboratoryOther = 'Indiquez le nom du laboratoire organisateur.'
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.endTime)) err.endTime = 'Heure requise.'
    if (!f.responsible.trim()) err.responsible = 'Indiquez le responsable.'
    if (!f.startDate) err.startDate = 'Date requise.'
    if (!f.endDate) err.endDate = 'Date requise.'
    if (f.startDate && f.endDate && f.endDate < f.startDate) err.endDate = 'La date de fin doit suivre la date de début.'
    if (!f.location.trim()) err.location = 'Indiquez le lieu.'
    if (!f.submissionDeadline) err.submissionDeadline = 'Date requise.'
    if (f.submissionDeadline && f.startDate && f.submissionDeadline >= f.startDate)
      err.submissionDeadline = 'La date limite doit précéder le début de la manifestation.'
  }
  if (step === 2) {
    if (!f.budget || Number(f.budget) <= 0) err.budget = 'Indiquez un budget prévisionnel positif.'
    if (feeCategories.some((c) => f.fees[c] === '' || Number(f.fees[c]) < 0)) err.fees = 'Indiquez des frais positifs ou nuls pour chaque catégorie.'
    else if (feeCategories.some((c) => !isStep10(f.fees[c]))) err.fees = 'Les frais doivent être des multiples de 10 DA.'
    else
      for (const c of feeCategories) {
        const [min, max, base] = [f.feeMin[c], f.feeMax[c], Number(f.fees[c])]
        if ((min && !isStep10(min)) || (max && !isStep10(max))) err.fees = `${categoryLabels[c]} : les bornes doivent être des multiples de 10 DA.`
        else if (min && Number(min) > base) err.fees = `${categoryLabels[c]} : le minimum ne peut pas dépasser le tarif de base.`
        else if (max && Number(max) < base) err.fees = `${categoryLabels[c]} : le maximum ne peut pas être inférieur au tarif de base.`
        if (err.fees) break
      }
  }
  return err
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function EventForm({ initial }: { initial?: ScientificEvent }) {
  const router = useRouter()
  const { saveEvent, user } = useApp()
  const { data: referential } = useApi<Referential>('/referential')
  const laboratories = referential?.laboratories ?? []
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<FormState>(() => {
    const f = fromEvent(initial)
    if (!initial && (user?.role === 'organisateur' || user?.role === 'directeur_labo')) f.responsible = user.name
    return f
  })
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})

  const set = <K extends keyof FormState>(k: K) => (v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }))

  function next() {
    const e = validate(step, form)
    setErrors(e)
    if (Object.keys(e).length) {
      toast.error('Veuillez corriger les champs signalés.')
      return
    }
    setStep((s) => Math.min(s + 1, steps.length - 1))
  }

  const otherLab = form.laboratory === OTHER_LAB
  const lab = otherLab ? undefined : laboratories.find((l) => l.id === form.laboratory)
  const labLabel = otherLab ? form.laboratoryOther.trim() : lab ? `${lab.name} (${lab.acronym})` : (initial?.laboratory ?? '')

  function build(): ScientificEvent {
    const base = initial
    return {
      id: base?.id ?? `evt-${Date.now()}`,
      slug: base?.slug ?? `evt-${Date.now()}`,
      title: form.title.trim(),
      type: form.type as EventType,
      description: form.description.trim(),
      objectives: form.objectives.split('\n').map((s) => s.trim()).filter(Boolean),
      themes: form.themes,
      laboratory: labLabel,
      laboratoryId: otherLab ? undefined : form.laboratory || undefined,
      laboratoryOther: otherLab ? form.laboratoryOther.trim() : undefined,
      facultyId: lab?.facultyId ?? base?.facultyId,
      faculty: lab?.faculty ?? base?.faculty ?? '',
      responsible: form.responsible,
      startDate: form.startDate,
      endDate: form.endDate,
      endTime: form.endTime,
      location: form.location,
      submissionDeadline: form.submissionDeadline,
      budget: Number(form.budget),
      documents: form.documents,
      status: base?.status ?? 'brouillon',
      cover: base?.cover ?? '/images/hero-conference.jpg',
      scientificCommittee: base?.scientificCommittee ?? [],
      organizingCommittee: base?.organizingCommittee ?? [],
      program: base?.program ?? [],
      speakers: base?.speakers ?? [],
      contactEmail: base?.contactEmail ?? user?.email ?? 'contact@univ-annaba.dz',
      fees: Object.fromEntries(feeCategories.map((c) => [c, Number(form.fees[c]) || 0])) as Record<ParticipantCategory, number>,
      feeBounds: Object.fromEntries(
        feeCategories.map((c) => {
          const base = Number(form.fees[c]) || 0
          const min = form.feeMin[c] ? Number(form.feeMin[c]) : base
          const max = form.feeMax[c] ? Number(form.feeMax[c]) : base
          return [c, { base, min, max, step: 10, negotiable: min < max }]
        }),
      ),
      notificationDate: base?.notificationDate,
      registrationDeadline: base?.registrationDeadline,
      titleEn: base?.titleEn,
      descriptionEn: base?.descriptionEn,
      isInternational: base?.isInternational,
      history: base?.history ?? [],
      participantsCount: base?.participantsCount ?? 0,
      papersCount: base?.papersCount ?? 0,
    }
  }

  async function save(submit: boolean) {
    for (let s = 0; s < 3; s++) {
      const e = validate(s, form)
      if (Object.keys(e).length && submit) {
        setErrors(e)
        setStep(s)
        toast.error('Le dossier est incomplet.', { description: `Vérifiez l’étape « ${steps[s]} ».` })
        return
      }
    }
    if (!submit && form.title.trim().length < 3) {
      setErrors({ title: 'Un titre est nécessaire pour enregistrer le brouillon.' })
      setStep(0)
      return
    }
    setBusy(true)
    try {
      const saved = await saveEvent(build(), submit)
      if (form.files.length) {
        const data = new FormData()
        for (const f of form.files) data.append('files', f)
        await apiFetch(`/events/${saved.id}/documents`, { body: data }).catch((err) =>
          toast.error('Documents non joints', { description: errorMessage(err) }),
        )
      }
      toast.success(submit ? 'Proposition transmise au Décanat' : 'Brouillon enregistré', {
        description: submit ? 'Statut : En attente de validation N2.' : 'Vous pourrez le compléter plus tard.',
      })
      router.push(`/espace/manifestations/${saved.id}`)
    } catch (err) {
      toast.error('Enregistrement impossible', { description: errorMessage(err) })
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-xs md:p-8">
      <Stepper steps={steps} current={step} />

      <div className="min-h-80">
        {step === 0 && (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field id="title" label="Titre de la manifestation" error={errors.title}>
                <Input id="title" value={form.title} onChange={(e) => set('title')(e.target.value)} aria-invalid={!!errors.title} className="h-10" placeholder="Ex. Conférence internationale sur…" />
              </Field>
            </div>
            <Field id="type" label="Type de manifestation" error={errors.type}>
              <SimpleSelect id="type" value={form.type} onChange={set('type')} invalid={!!errors.type} options={types.map((t) => ({ value: t, label: t }))} />
            </Field>
            <Field id="themes" label="Thématiques" error={errors.themes} hint="Appuyez sur Entrée pour ajouter une thématique.">
              <TagInput id="themes" value={form.themes} onChange={set('themes')} invalid={!!errors.themes} placeholder="Ex. Apprentissage profond" />
            </Field>
            <div className="md:col-span-2">
              <Field id="description" label="Description" error={errors.description}>
                <Textarea id="description" rows={4} value={form.description} onChange={(e) => set('description')(e.target.value)} aria-invalid={!!errors.description} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field id="objectives" label="Objectifs scientifiques" error={errors.objectives} hint="Un objectif par ligne.">
                <Textarea id="objectives" rows={3} value={form.objectives} onChange={(e) => set('objectives')(e.target.value)} aria-invalid={!!errors.objectives} />
              </Field>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-5 md:grid-cols-2">
            <Field id="laboratory" label="Laboratoire organisateur" error={errors.laboratory}>
              <SimpleSelect
                id="laboratory"
                value={form.laboratory}
                onChange={set('laboratory')}
                invalid={!!errors.laboratory}
                options={[...laboratories.map((l) => ({ value: l.id, label: `${l.acronym} – ${l.name}` })), { value: OTHER_LAB, label: 'Autre (écrire)' }]}
              />
            </Field>
            {otherLab && (
              <Field id="laboratoryOther" label="Nom du laboratoire organisateur" error={errors.laboratoryOther}>
                <Input id="laboratoryOther" required value={form.laboratoryOther} onChange={(e) => set('laboratoryOther')(e.target.value)} aria-invalid={!!errors.laboratoryOther} className="h-10" maxLength={200} />
              </Field>
            )}
            <Field id="responsible" label="Responsable de la manifestation" error={errors.responsible}>
              <Input id="responsible" value={form.responsible} onChange={(e) => set('responsible')(e.target.value)} aria-invalid={!!errors.responsible} className="h-10" />
            </Field>
            <Field id="startDate" label="Date de début" error={errors.startDate}>
              <Input id="startDate" type="date" value={form.startDate} onChange={(e) => set('startDate')(e.target.value)} aria-invalid={!!errors.startDate} className="h-10" />
            </Field>
            <Field id="endDate" label="Date de fin" error={errors.endDate}>
              <Input id="endDate" type="date" value={form.endDate} onChange={(e) => set('endDate')(e.target.value)} aria-invalid={!!errors.endDate} className="h-10" />
            </Field>
            <Field id="endTime" label="Heure de fin" error={errors.endTime}>
              <Input id="endTime" type="time" value={form.endTime} onChange={(e) => set('endTime')(e.target.value)} aria-invalid={!!errors.endTime} className="h-10" />
            </Field>
            <Field id="location" label="Lieu" error={errors.location}>
              <Input id="location" value={form.location} onChange={(e) => set('location')(e.target.value)} aria-invalid={!!errors.location} className="h-10" placeholder="Ex. Auditorium, Campus Sidi Amar" />
            </Field>
            <Field id="submissionDeadline" label="Date limite de soumission" error={errors.submissionDeadline}>
              <Input id="submissionDeadline" type="date" value={form.submissionDeadline} onChange={(e) => set('submissionDeadline')(e.target.value)} aria-invalid={!!errors.submissionDeadline} className="h-10" />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-5 md:grid-cols-2">
            <Field id="budget" label="Budget prévisionnel (DA)" error={errors.budget}>
              <Input id="budget" type="number" min={0} inputMode="numeric" value={form.budget} onChange={(e) => set('budget')(e.target.value)} aria-invalid={!!errors.budget} className="h-10" />
            </Field>
            <div className="md:col-span-2">
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">Frais d’inscription par catégorie (DA)</legend>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {feeCategories.map((c) => (
                    <div key={c} className="flex flex-col gap-1.5">
                      <Label htmlFor={`fee-${c}`} className="text-xs text-muted-foreground">{categoryLabels[c]}</Label>
                      <Input
                        id={`fee-${c}`}
                        type="number"
                        min={0}
                        step={10}
                        inputMode="numeric"
                        value={form.fees[c]}
                        onChange={(e) => set('fees')({ ...form.fees, [c]: e.target.value })}
                        aria-invalid={!!errors.fees}
                        className="h-10"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <Input
                          type="number"
                          min={0}
                          step={10}
                          inputMode="numeric"
                          aria-label={`${categoryLabels[c]} : tarif minimum`}
                          placeholder="Min."
                          value={form.feeMin[c]}
                          onChange={(e) => set('feeMin')({ ...form.feeMin, [c]: e.target.value })}
                          className="h-9 text-xs"
                        />
                        <Input
                          type="number"
                          min={0}
                          step={10}
                          inputMode="numeric"
                          aria-label={`${categoryLabels[c]} : tarif maximum`}
                          placeholder="Max."
                          value={form.feeMax[c]}
                          onChange={(e) => set('feeMax')({ ...form.feeMax, [c]: e.target.value })}
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {errors.fees && <p className="text-xs text-destructive">{errors.fees}</p>}
              </fieldset>
            </div>
            <div className="md:col-span-2">
              <Field id="documents" label="Documents justificatifs" hint="PDF, DOCX, XLSX">
                <label
                  htmlFor="documents"
                  className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-surface px-6 py-8 text-center transition-colors hover:border-primary"
                >
                  <FileUp className="size-6 text-primary" aria-hidden />
                  <span className="text-sm font-medium">Cliquez pour ajouter des fichiers</span>
                  <span className="text-xs text-muted-foreground">10 Mo maximum par fichier</span>
                  <input
                    id="documents"
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xls,.xlsx"
                    className="sr-only"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []).filter((f) => !form.files.some((x) => x.name === f.name))
                      const tooBig = picked.find((f) => f.size > 10 * 1024 * 1024)
                      if (tooBig) toast.error(`${tooBig.name} dépasse 10 Mo.`)
                      setForm((f) => ({ ...f, files: [...f.files, ...picked.filter((x) => x.size <= 10 * 1024 * 1024)] }))
                      e.target.value = ''
                    }}
                  />
                </label>
              </Field>
              {(form.documents.length > 0 || form.files.length > 0) && (
                <ul className="mt-3 flex flex-col divide-y rounded-lg border">
                  {form.documents.map((d) => (
                    <li key={`saved-${d}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <Paperclip className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1 truncate">{d}</span>
                      <span className="text-xs text-muted-foreground">déjà joint</span>
                    </li>
                  ))}
                  {form.files.map((f) => (
                    <li key={f.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <Paperclip className="size-4 text-muted-foreground" aria-hidden />
                      <span className="flex-1 truncate">{f.name}</span>
                      <button type="button" onClick={() => setForm((x) => ({ ...x, files: x.files.filter((y) => y !== f) }))} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label={`Retirer ${f.name}`}>
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <dl className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            {[
              ['Titre', form.title],
              ['Type', form.type],
              ['Laboratoire', labLabel],
              ['Responsable', form.responsible],
              ['Dates', form.startDate && form.endDate ? `${formatDate(form.startDate)} → ${formatDate(form.endDate)}, ${form.endTime}` : '—'],
              ['Lieu', form.location],
              ['Date limite de soumission', form.submissionDeadline ? formatDate(form.submissionDeadline) : '—'],
              ['Budget prévisionnel', form.budget ? formatDZD(Number(form.budget)) : '—'],
              ['Thématiques', form.themes.join(', ') || '—'],
              [
                'Frais (communicant / auditeur / étudiant / personnel)',
                feeCategories
                  .map((c) => {
                    const fee = formatDZD(Number(form.fees[c]) || 0)
                    return form.feeMin[c] || form.feeMax[c] ? `${fee} (${form.feeMin[c] || form.fees[c]}–${form.feeMax[c] || form.fees[c]})` : fee
                  })
                  .join(' · '),
              ],
              ['Documents', form.documents.length + form.files.length ? `${form.documents.length + form.files.length} fichier(s)` : 'Aucun'],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1 border-b pb-3">
                <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                <dd className="text-sm font-medium text-foreground">{v || '—'}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className="h-10 px-4" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft aria-hidden />
            Précédent
          </Button>
          <Button variant="outline" className="h-10 px-4" disabled={busy} onClick={() => save(false)}>
            <Save aria-hidden />
            Enregistrer le brouillon
          </Button>
        </div>
        {step < steps.length - 1 ? (
          <Button className="h-10 px-4" onClick={next}>
            Continuer
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button className="h-10 px-4" disabled={busy} onClick={() => save(true)}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
            Soumettre pour validation
          </Button>
        )}
      </div>
    </div>
  )
}
