'use client'

import { useState } from 'react'
import { Building2, CreditCard, Loader2, Lock, ShieldCheck } from 'lucide-react'
import { DemoNotice } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { categoryLabels, formatDZD } from '@/lib/labels'
import type { Registration, ScientificEvent } from '@/lib/types'
import { cn } from '@/lib/utils'

const methods = [
  { id: 'cib', label: 'Carte CIB / Edahabia', hint: 'Paiement en ligne via SATIM (simulé)', icon: CreditCard },
  { id: 'virement', label: 'Virement bancaire', hint: 'Ordre de virement au Trésor (simulé)', icon: Building2 },
] as const

export function PaymentPanel({ registration, event, onPaid }: { registration: Registration; event: ScientificEvent; onPaid: () => void }) {
  const [method, setMethod] = useState<(typeof methods)[number]['id']>('cib')
  const [phase, setPhase] = useState<'idle' | 'processing'>('idle')

  async function pay() {
    setPhase('processing')
    await new Promise((r) => setTimeout(r, 1600))
    onPaid()
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Manifestation</span><span className="max-w-60 truncate text-right font-medium">{event.title}</span></div>
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Catégorie</span><span className="font-medium">{categoryLabels[registration.category]}</span></div>
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">N° d’inscription</span><span className="font-mono text-xs font-medium">{registration.id.toUpperCase()}</span></div>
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

      <DemoNotice>
        Paiement simulé : aucune donnée bancaire n’est demandée ni traitée. En production, l’utilisateur serait redirigé vers la
        passerelle sécurisée SATIM.
      </DemoNotice>

      <Button onClick={pay} disabled={phase === 'processing'} className="h-11">
        {phase === 'processing' ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
        {phase === 'processing' ? 'Traitement sécurisé en cours…' : `Simuler le paiement de ${formatDZD(registration.amount)}`}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-primary" aria-hidden />
        Transaction chiffrée – environnement de démonstration
      </p>
    </div>
  )
}
