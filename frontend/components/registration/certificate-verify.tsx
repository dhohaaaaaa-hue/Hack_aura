'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { BadgeCheck, Loader2, SearchCheck, ShieldAlert } from 'lucide-react'
import { certificateCode } from './participant-views'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { categoryLabels, formatDateRange } from '@/lib/labels'
import { useApp } from '@/lib/store'

type Found = { name: string; event: string; date: string; role: string; code: string }

export function CertificateVerify() {
  const params = useSearchParams()
  const { registrations, events } = useApp()
  const [code, setCode] = useState(params.get('code') ?? '')
  const [state, setState] = useState<'idle' | 'loading' | 'found' | 'missing'>('idle')
  const [found, setFound] = useState<Found | null>(null)

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!code.trim()) return
    setState('loading')
    await new Promise((r) => setTimeout(r, 700))
    const target = code.trim().toUpperCase()
    const reg = registrations.find((r) => r.attended && certificateCode(r) === target)
    if (reg) {
      const ev = events.find((x) => x.id === reg.eventId)!
      setFound({ name: reg.participantName, event: ev.title, date: formatDateRange(ev.startDate, ev.endDate), role: categoryLabels[reg.category], code: target })
      setState('found')
    } else {
      setFound(null)
      setState('missing')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={verify} className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs md:p-6">
        <Label htmlFor="cert-code">Code de vérification</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input id="cert-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="UBMA-ATT-2026-XXXX" className="h-11 font-mono uppercase" />
          <Button type="submit" className="h-11 px-5" disabled={state === 'loading'}>
            {state === 'loading' ? <Loader2 className="animate-spin" aria-hidden /> : <SearchCheck aria-hidden />}
            Vérifier
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Le code figure en bas de l’attestation, sous le QR code. Exemple : UBMA-ATT-2026-7F3A</p>
      </form>

      <div aria-live="polite">
        {state === 'found' && found && (
          <div className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-primary/5 p-6">
            <div className="flex items-center gap-3">
              <BadgeCheck className="size-8 text-primary" aria-hidden />
              <div>
                <p className="font-heading text-lg font-bold text-primary">Attestation authentique</p>
                <p className="text-xs text-muted-foreground">Délivrée par l’Université Badji Mokhtar – Annaba</p>
              </div>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">Titulaire</dt><dd className="font-semibold">{found.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Qualité</dt><dd className="font-semibold">{found.role}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Manifestation</dt><dd className="font-semibold">{found.event}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Dates</dt><dd className="font-semibold">{found.date}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Code</dt><dd className="font-mono font-semibold">{found.code}</dd></div>
            </dl>
          </div>
        )}
        {state === 'missing' && (
          <div className="flex items-start gap-3 rounded-xl border-2 border-brand-red/40 bg-brand-red/5 p-6">
            <ShieldAlert className="size-7 shrink-0 text-brand-red" aria-hidden />
            <div>
              <p className="font-heading font-bold text-brand-red">Aucune attestation ne correspond à ce code</p>
              <p className="text-sm leading-relaxed text-muted-foreground">Vérifiez la saisie ou contactez le service des activités scientifiques.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
