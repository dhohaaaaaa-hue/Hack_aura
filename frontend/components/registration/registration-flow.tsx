'use client'

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, QrCode, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { PaymentPanel } from './payment-panel'
import { Stepper } from '@/components/shared/stepper'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { categoryDescriptions, categoryLabels, formatDateRange, formatDZD } from '@/lib/labels'
import { roleLabels } from '@/lib/roles'
import { useApp } from '@/lib/store'
import type { ParticipantCategory, Registration } from '@/lib/types'
import { cn } from '@/lib/utils'

const steps = ['Catégorie', 'Informations', 'Paiement', 'Confirmation']

export function RegistrationFlow({ id }: { id: string }) {
  const { events, user, ready, login, register, pay } = useApp()
  const event = events.find((e) => e.id === id)
  const [step, setStep] = useState(0)
  const [category, setCategory] = useState<ParticipantCategory | ''>('')
  const [institution, setInstitution] = useState('Université Badji Mokhtar – Annaba')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [registration, setRegistration] = useState<Registration | null>(null)

  if (!event) notFound()
  if (!ready) return null

  const header = (
    <div className="flex flex-col gap-2">
      <Link href={`/manifestations/${event.id}`} className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        Retour à la manifestation
      </Link>
      <h1 className="text-2xl font-bold text-balance md:text-3xl">Inscription – {event.title}</h1>
      <p className="text-sm text-muted-foreground">{formatDateRange(event.startDate, event.endDate)} · {event.location}</p>
    </div>
  )

  if (!user)
    return (
      <div className="flex flex-col gap-8">
        {header}
        <div className="flex flex-col gap-4 rounded-xl border bg-card p-6 shadow-xs">
          <p className="font-semibold">Connectez-vous pour vous inscrire</p>
          <p className="text-sm text-muted-foreground">Un compte est nécessaire pour gérer votre inscription, votre badge et votre attestation.</p>
          <div className="flex flex-wrap gap-2">
            <Button className="h-10 px-4" onClick={() => login('participant')}>Continuer en tant que participant (démo)</Button>
            <Link href={`/connexion?role=participant&next=/manifestations/${event.id}/inscription`} className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}>Se connecter</Link>
          </div>
        </div>
      </div>
    )

  function submitInfo() {
    const err: Record<string, string> = {}
    if (!institution.trim()) err.institution = 'Indiquez votre établissement.'
    if (!/^0[5-7]\d{8}$/.test(phone.replace(/\s/g, ''))) err.phone = 'Numéro algérien attendu (ex. 0661 23 45 67).'
    setErrors(err)
    if (Object.keys(err).length) return
    const reg = register({ eventId: event!.id, category: category as ParticipantCategory, institution })
    setRegistration(reg)
    toast.success('Inscription enregistrée', { description: 'Il ne reste plus qu’à régler les frais.' })
    setStep(2)
  }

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
                {(Object.keys(event.fees) as ParticipantCategory[]).map((c) => (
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
              <div className="grid gap-5 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="name">Nom complet</Label>
                  <Input id="name" value={user.name} readOnly className="h-10 bg-surface" />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input id="email" value={user.email} readOnly className="h-10 bg-surface" />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="institution">Établissement</Label>
                  <Input id="institution" value={institution} onChange={(e) => setInstitution(e.target.value)} aria-invalid={!!errors.institution} className="h-10" />
                  {errors.institution && <p className="text-xs text-destructive">{errors.institution}</p>}
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="phone">Téléphone</Label>
                  <Input id="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!errors.phone} placeholder="0661 23 45 67" className="h-10" />
                  {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Profil connecté : {roleLabels[user.role]}</p>
              <div className="flex justify-between pt-2">
                <Button variant="ghost" className="h-10 px-4" onClick={() => setStep(0)}><ArrowLeft aria-hidden />Précédent</Button>
                <Button className="h-10 px-4" onClick={submitInfo}>Confirmer l’inscription<ArrowRight aria-hidden /></Button>
              </div>
            </div>
          )}

          {step === 2 && registration && (
            <PaymentPanel
              registration={registration}
              event={event}
              onPaid={() => {
                const updated = pay(registration.id)
                if (updated) setRegistration(updated)
                toast.success('Paiement accepté', { description: 'Votre badge est disponible.' })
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
                  Un e-mail de confirmation a été envoyé à {user.email}. Présentez votre badge QR à l’accueil le jour de la manifestation.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/espace/badge" className={cn(buttonVariants(), 'h-10 px-4')}><QrCode aria-hidden />Afficher mon badge</Link>
                <Link href={`/espace/inscriptions/${registration.id}/recu`} className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}><Receipt aria-hidden />Télécharger le reçu</Link>
              </div>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs lg:sticky lg:top-28 lg:self-start">
          <h2 className="font-semibold">Récapitulatif</h2>
          <dl className="flex flex-col gap-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Catégorie</dt><dd className="font-medium">{category ? categoryLabels[category] : '—'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Clôture</dt><dd className="font-medium">{event.registrationDeadline ? formatDateRange(event.registrationDeadline, event.registrationDeadline) : '—'}</dd></div>
            <div className="flex justify-between gap-4 border-t pt-3"><dt className="font-semibold">Total</dt><dd className="font-heading text-lg font-bold text-primary tabular-nums">{category ? formatDZD(event.fees[category]) : '—'}</dd></div>
          </dl>
        </aside>
      </div>
    </div>
  )
}
