'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarX2, Award, CheckCircle2, Loader2, QrCode, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { PaymentPanel } from './payment-panel'
import { EmptyState } from '@/components/shared/page-blocks'
import { Stepper } from '@/components/shared/stepper'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { apiFetch, downloadFile, errorMessage } from '@/lib/api'
import { categoryDescriptions, categoryLabels, formatDateRange, formatDZD } from '@/lib/labels'
import { roleLabels } from '@/lib/roles'
import { guestTokenFor, rememberGuestRegistration, useApp } from '@/lib/store'
import type { ParticipantCategory, Registration, ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'

const steps = ['Catégorie', 'Informations', 'Paiement', 'Confirmation']

const CATEGORIES: ParticipantCategory[] = ['communicant', 'auditeur', 'etudiant', 'personnel']

export function RegistrationFlow({ id }: { id: string }) {
  const { user, ready, register, registrations } = useApp()
  const params = useSearchParams()
  const { data: event, loading, error: loadError } = useApi<ScientificEvent>(`/public/events/${encodeURIComponent(id)}`)
  const requestedCategory = params.get('category') as ParticipantCategory | null
  const [step, setStep] = useState(0)
  const [category, setCategory] = useState<ParticipantCategory | ''>(requestedCategory && CATEGORIES.includes(requestedCategory) ? requestedCategory : '')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [institution, setInstitution] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [registration, setRegistration] = useState<Registration | null>(null)
  const [token, setToken] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  // Pré-remplissage unique de l'établissement à partir du compte connecté.
  const [prefilled, setPrefilled] = useState(false)
  if (!prefilled && user?.institution && !institution) {
    setPrefilled(true)
    setInstitution(user.institution)
  }

  // Reprise d'une inscription (lien reçu par e-mail ou inscription précédente depuis ce navigateur)
  const urlToken = params.get('token') ?? undefined
  // Sans lien : inscription déjà effectuée à cette manifestation (compte ou ce navigateur), pour ne pas repartir de zéro.
  const existing = registrations.find((r) => r.eventId === event?.id && r.status !== 'annulee')
  const ref = params.get('ref') ?? existing?.reference
  useEffect(() => {
    if (!ref || !ready) return
    const t = urlToken ?? guestTokenFor(ref)
    if (urlToken) rememberGuestRegistration(ref, urlToken)
    apiFetch<Registration>(`/registrations/${encodeURIComponent(ref)}`, { headers: t ? { 'X-Registration-Token': t } : {} })
      .then((r) => {
        setRegistration(r)
        setToken(t)
        setCategory(r.category)
        setStep(r.status === 'paiement_attente' ? 2 : r.status === 'annulee' ? 0 : 3)
      })
      .catch((err) => toast.error('Inscription introuvable', { description: errorMessage(err) }))
  }, [ref, urlToken, ready])

  if (loading || !ready)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  if (!event)
    return <EmptyState icon={CalendarX2} title="Inscriptions indisponibles" description={loadError ?? 'Cette manifestation n’existe pas ou n’est pas publiée.'} />

  const closed =
    (event.registrationDeadline && new Date(event.registrationDeadline + 'T23:59:59') < new Date()) || new Date(event.endDate + 'T23:59:59') < new Date()

  const header = (
    <div className="flex flex-col gap-2">
      <Link href={`/manifestations/${event.slug}`} className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        Retour à la manifestation
      </Link>
      <h1 className="text-2xl font-bold text-balance md:text-3xl">Inscription – {event.title}</h1>
      <p className="text-sm text-muted-foreground">{formatDateRange(event.startDate, event.endDate)} · {event.location}</p>
    </div>
  )

  if (closed && !registration)
    return (
      <div className="flex flex-col gap-8">
        {header}
        <EmptyState icon={CalendarX2} title="Inscriptions closes" description="La date limite d’inscription est dépassée pour cette manifestation." />
      </div>
    )

  async function submitInfo() {
    const err: Record<string, string> = {}
    if (!user) {
      if (!firstName.trim()) err.firstName = 'Indiquez votre prénom.'
      if (!lastName.trim()) err.lastName = 'Indiquez votre nom.'
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) err.email = 'Adresse e-mail invalide.'
    }
    if (institution.trim().length < 2) err.institution = 'Indiquez votre établissement.'
    if (phone.trim() && !/^\+?[\d\s.-]{8,20}$/.test(phone.trim())) err.phone = 'Numéro de téléphone invalide (ex. 0661 23 45 67).'
    setErrors(err)
    if (Object.keys(err).length) return
    setBusy(true)
    try {
      const reg = await register({
        eventId: event!.id,
        category: category as ParticipantCategory,
        institution: institution.trim(),
        phone: phone.trim() || undefined,
        ...(user ? {} : { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim() }),
      })
      setRegistration(reg)
      setToken(reg.accessToken)
      if (reg.status === 'paiement_attente') {
        toast.success(reg.resumed ? 'Inscription retrouvée' : 'Inscription enregistrée', { description: 'Il ne reste plus qu’à régler les frais.' })
        setStep(2)
      } else {
        toast.success('Inscription confirmée', { description: 'Inscription gratuite : votre badge est disponible.' })
        setStep(3)
      }
    } catch (err) {
      toast.error('Inscription impossible', { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  const tokenHeaders = token ? { 'X-Registration-Token': token } : undefined
  const dl = (kind: 'receipt' | 'badge' | 'certificate', name: string) =>
    downloadFile(`/registrations/${encodeURIComponent(registration!.reference ?? registration!.id)}/${kind}`, name, { headers: tokenHeaders }).catch((err) =>
      toast.error('Téléchargement impossible', { description: errorMessage(err) }),
    )

  return (
    <div className="flex flex-col gap-8">
      {header}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-xs md:p-8">
          <Stepper steps={steps} current={step} />

          {step === 0 && (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 font-heading font-semibold">Choisissez votre catégorie de participant</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {CATEGORIES.map((c) => (
                  <label key={c} className={cn('flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors', category === c ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted')}>
                    <span className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <input type="radio" name="category" value={c} checked={category === c} onChange={() => setCategory(c)} className="size-4 accent-primary" />
                        {categoryLabels[c]}
                      </span>
                      <span className="font-heading text-sm font-bold text-primary tabular-nums">{formatDZD(event.fees[c])}</span>
                    </span>
                    <span className="pl-6 text-xs leading-relaxed text-muted-foreground">{categoryDescriptions[c]}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end pt-4">
                <Button className="h-10 px-4" disabled={!category} onClick={() => setStep(1)}>Continuer<ArrowRight aria-hidden /></Button>
              </div>
            </fieldset>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-5">
              {!user && (
                <p className="rounded-lg bg-surface p-3 text-sm text-muted-foreground">
                  Aucun compte n’est nécessaire : un lien personnel de suivi vous sera envoyé par e-mail.{' '}
                  <Link href={`/connexion?next=/manifestations/${event.slug}/inscription`} className="font-medium text-primary hover:underline">
                    J’ai déjà un compte
                  </Link>
                </p>
              )}
              <div className="grid gap-5 md:grid-cols-2">
                {user ? (
                  <>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="name">Nom complet</Label>
                      <Input id="name" value={user.name} readOnly className="h-10 bg-surface" />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="email">E-mail</Label>
                      <Input id="email" value={user.email} readOnly className="h-10 bg-surface" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="firstName">Prénom</Label>
                      <Input id="firstName" autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} aria-invalid={!!errors.firstName} className="h-10" />
                      {errors.firstName && <p className="text-xs text-destructive">{errors.firstName}</p>}
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="lastName">Nom</Label>
                      <Input id="lastName" autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} aria-invalid={!!errors.lastName} className="h-10" />
                      {errors.lastName && <p className="text-xs text-destructive">{errors.lastName}</p>}
                    </div>
                    <div className="flex flex-col gap-2 md:col-span-2">
                      <Label htmlFor="email">E-mail</Label>
                      <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} className="h-10" />
                      {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
                    </div>
                  </>
                )}
                <div className="flex flex-col gap-2">
                  <Label htmlFor="institution">Établissement</Label>
                  <Input id="institution" value={institution} onChange={(e) => setInstitution(e.target.value)} aria-invalid={!!errors.institution} className="h-10" />
                  {errors.institution && <p className="text-xs text-destructive">{errors.institution}</p>}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="phone">Téléphone (facultatif)</Label>
                  <Input id="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!errors.phone} placeholder="0661 23 45 67" className="h-10" />
                  {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
                </div>
              </div>
              {user && <p className="text-xs text-muted-foreground">Profil connecté : {roleLabels[user.role]}</p>}
              <div className="flex justify-between pt-2">
                <Button variant="ghost" className="h-10 px-4" onClick={() => setStep(0)}><ArrowLeft aria-hidden />Précédent</Button>
                <Button className="h-10 px-4" disabled={busy} onClick={submitInfo}>
                  {busy && <Loader2 className="animate-spin" aria-hidden />}
                  Confirmer l’inscription<ArrowRight aria-hidden />
                </Button>
              </div>
            </div>
          )}

          {step === 2 && registration && (
            <PaymentPanel
              registration={registration}
              event={event}
              token={token}
              onUpdate={setRegistration}
              onPaid={(updated) => {
                setRegistration(updated)
                toast.success('Paiement accepté', { description: 'Votre reçu et votre badge sont disponibles.' })
                setStep(3)
              }}
            />
          )}

          {step === 3 && registration && (
            <div className="flex flex-col items-center gap-5 py-6 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                <CheckCircle2 className="size-8" aria-hidden />
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="text-xl font-bold">Inscription confirmée</h2>
                <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                  Un e-mail de confirmation a été envoyé à {registration.email}. Présentez votre badge QR à l’accueil le jour de la manifestation.
                </p>
                <p className="font-mono text-xs text-muted-foreground">Réf. {registration.reference} · Badge {registration.badgeNumber}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button className="h-10 px-4" onClick={() => dl('badge', `badge-${registration.badgeNumber}.pdf`)}><QrCode aria-hidden />Télécharger mon badge</Button>
                {registration.payment && (
                  <Button variant="outline" className="h-10 px-4" onClick={() => dl('receipt', `recu-${registration.reference}.pdf`)}><Receipt aria-hidden />Télécharger le reçu</Button>
                )}
                {registration.documents?.certificate && (
                  <Button variant="outline" className="h-10 px-4" onClick={() => dl('certificate', `attestation-${registration.reference}.pdf`)}><Award aria-hidden />Télécharger l’attestation</Button>
                )}
                {user && <Link href="/espace/inscriptions" className={cn(buttonVariants({ variant: 'ghost' }), 'h-10 px-4')}>Mes inscriptions</Link>}
              </div>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs lg:sticky lg:top-28 lg:self-start">
          <h2 className="font-semibold">Récapitulatif</h2>
          <dl className="flex flex-col gap-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Catégorie</dt><dd className="font-medium">{category ? categoryLabels[category] : '—'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Clôture</dt><dd className="font-medium">{event.registrationDeadline ? formatDateRange(event.registrationDeadline, event.registrationDeadline) : formatDateRange(event.startDate, event.startDate)}</dd></div>
            <div className="flex justify-between gap-4 border-t pt-3"><dt className="font-semibold">Total</dt><dd className="font-heading text-lg font-bold text-primary tabular-nums">{registration ? formatDZD(registration.amount) : category ? formatDZD(event.fees[category]) : '—'}</dd></div>
          </dl>
        </aside>
      </div>
    </div>
  )
}
