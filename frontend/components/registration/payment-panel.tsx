'use client'

import { useRef, useState } from 'react'
import { AlertTriangle, CreditCard, Loader2, Lock, RotateCcw, ShieldCheck, Wallet } from 'lucide-react'
import { DemoNotice } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { errorMessage } from '@/lib/api'
import { categoryLabels, formatDZD } from '@/lib/labels'
import { useApp, type PaymentInput } from '@/lib/store'
import type { PaymentTransaction, Registration, ScientificEvent } from '@/lib/types'
import { cn } from '@/lib/utils'

const methods = [
  { id: 'CIB', label: 'Carte CIB', hint: 'Paiement en ligne via la passerelle SATIM (simulée)', icon: CreditCard },
  { id: 'EDAHABIA', label: 'Carte Edahabia', hint: 'Algérie Poste (simulée)', icon: Wallet },
] as const

const TEST_CARDS = [
  { number: '4242 4242 4242 4242', outcome: 'Paiement accepté' },
  { number: '4000 0000 0000 0002', outcome: 'Refus (fonds insuffisants)' },
  { number: '4000 0000 0000 0119', outcome: 'Délai dépassé (en attente puis échec)' },
]

const txStatus: Record<PaymentTransaction['status'], { label: string; className: string }> = {
  pending: { label: 'En cours', className: 'text-amber-700' },
  succeeded: { label: 'Réussi', className: 'text-primary' },
  failed: { label: 'Refusé', className: 'text-brand-red' },
  timeout: { label: 'Sans réponse', className: 'text-amber-700' },
  expired: { label: 'Expiré', className: 'text-muted-foreground' },
  cancelled: { label: 'Annulé', className: 'text-muted-foreground' },
}

function newKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function formatCard(v: string) {
  return v
    .replace(/\D/g, '')
    .slice(0, 19)
    .replace(/(.{4})/g, '$1 ')
    .trim()
}

/**
 * Paiement par la passerelle simulée. Le numéro de carte est transmis une seule fois au serveur pour déterminer
 * l'issue (cartes de test) : il n'est jamais stocké (seuls les 4 derniers chiffres sont conservés pour l'historique).
 * Chaque tentative porte une clé d'idempotence : un double clic ou un rechargement ne crée jamais de second débit.
 */
export function PaymentPanel({
  registration,
  event,
  token,
  onPaid,
  onUpdate,
}: {
  registration: Registration
  event: ScientificEvent
  token?: string
  onPaid: (registration: Registration) => void
  onUpdate?: (registration: Registration) => void
}) {
  const { pay } = useApp()
  const [method, setMethod] = useState<PaymentInput['provider']>('CIB')
  const [card, setCard] = useState('')
  const [holder, setHolder] = useState(registration.participantName)
  const [phase, setPhase] = useState<'idle' | 'processing'>('idle')
  const [error, setError] = useState<string | null>(null)
  const attemptKey = useRef<string | null>(null)
  const history = registration.transactions ?? []

  async function submit() {
    setError(null)
    if (card.replace(/\D/g, '').length < 12) {
      setError('Saisissez le numéro de carte (utilisez une carte de test ci-dessous).')
      return
    }
    // Même clé tant que la tentative n'a pas reçu de réponse (protection double clic / réseau).
    attemptKey.current ??= newKey()
    setPhase('processing')
    try {
      const res = await pay(
        registration.reference ?? registration.id,
        { provider: method, cardNumber: card, cardHolder: holder || undefined, idempotencyKey: attemptKey.current },
        token,
      )
      attemptKey.current = null
      onUpdate?.(res.registration)
      if (res.transaction.status === 'succeeded') {
        onPaid(res.registration)
      } else {
        setError(res.transaction.failureReason ?? 'Le paiement n’a pas abouti. Aucun montant n’a été débité.')
      }
    } catch (err) {
      const status = (err as { status?: number }).status
      // Erreur métier (4xx) : la tentative est terminée, une nouvelle clé sera utilisée.
      if (status && status >= 400 && status < 500) attemptKey.current = null
      setError(errorMessage(err))
    } finally {
      setPhase('idle')
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Manifestation</span><span className="max-w-60 truncate text-right font-medium">{event.title}</span></div>
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Catégorie</span><span className="font-medium">{categoryLabels[registration.category]}</span></div>
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">N° d’inscription</span><span className="font-mono text-xs font-medium">{registration.reference ?? registration.id}</span></div>
        <div className="flex items-end justify-between border-t pt-3">
          <span className="text-sm font-semibold">Montant à régler</span>
          <span className="font-heading text-2xl font-bold text-primary tabular-nums">{formatDZD(registration.amount)}</span>
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Mode de paiement</legend>
        {methods.map((m) => (
          <label key={m.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors', method === m.id ? 'border-primary bg-primary/5' : 'hover:bg-muted')}>
            <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="size-4 accent-primary" />
            <m.icon className="size-5 text-primary" aria-hidden />
            <span className="flex flex-col">
              <span className="text-sm font-medium">{m.label}</span>
              <span className="text-xs text-muted-foreground">{m.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="card">Numéro de carte</Label>
          <Input
            id="card"
            inputMode="numeric"
            autoComplete="off"
            value={card}
            onChange={(e) => setCard(formatCard(e.target.value))}
            placeholder="4242 4242 4242 4242"
            className="h-10 font-mono"
          />
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="holder">Titulaire</Label>
          <Input id="holder" autoComplete="off" value={holder} onChange={(e) => setHolder(e.target.value)} className="h-10" />
        </div>
      </div>

      <DemoNotice>
        Passerelle simulée : utilisez une carte de test. Aucune donnée bancaire n’est conservée.
        <span className="mt-1 flex flex-col gap-0.5">
          {TEST_CARDS.map((c) => (
            <button key={c.number} type="button" onClick={() => setCard(c.number)} className="w-fit text-left hover:underline">
              <span className="font-mono">{c.number}</span> — {c.outcome}
            </button>
          ))}
        </span>
      </DemoNotice>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-brand-red/30 bg-brand-red/5 p-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-brand-red" aria-hidden />
          <span>
            {error}
            <span className="block text-xs text-muted-foreground">Votre inscription est conservée : vous pouvez réessayer.</span>
          </span>
        </p>
      )}

      <Button onClick={submit} disabled={phase === 'processing'} className="h-11">
        {phase === 'processing' ? <Loader2 className="animate-spin" aria-hidden /> : error ? <RotateCcw aria-hidden /> : <Lock aria-hidden />}
        {phase === 'processing' ? 'Traitement sécurisé en cours…' : `${error ? 'Réessayer' : 'Payer'} ${formatDZD(registration.amount)}`}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-primary" aria-hidden />
        Transaction protégée contre les doubles débits – environnement de démonstration
      </p>

      {history.length > 0 && (
        <div className="flex flex-col gap-2 border-t pt-4">
          <p className="text-sm font-semibold">Historique des tentatives</p>
          <ul className="flex flex-col divide-y rounded-lg border text-xs">
            {history.map((t) => (
              <li key={t.reference} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="font-mono">{t.reference}</span>
                <span className="text-muted-foreground">{new Date(t.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <span className={cn('font-semibold', txStatus[t.status]?.className)}>{txStatus[t.status]?.label ?? t.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
