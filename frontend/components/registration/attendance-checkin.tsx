'use client'

import { useState } from 'react'
import { CheckCircle2, Keyboard, ScanLine, XCircle } from 'lucide-react'
import { DemoNotice, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { categoryLabels } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Registration } from '@/lib/types'
import { cn } from '@/lib/utils'

type Result = { ok: boolean; registration?: Registration; reason?: string; code: string }

export function AttendanceCheckin() {
  const { registrations, markAttendance } = useApp()
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [log, setLog] = useState<Result[]>([])
  const last = log[0]

  function check(value: string) {
    if (!value.trim()) return
    const res = markAttendance(value)
    setLog((l) => [{ ...res, code: value.trim().toUpperCase() }, ...l].slice(0, 8))
    setCode('')
  }

  async function simulateScan() {
    setScanning(true)
    await new Promise((r) => setTimeout(r, 1200))
    setScanning(false)
    const candidate = registrations.find((r) => (r.status === 'payee' || r.status === 'confirmee') && !r.attended) ?? registrations[0]
    check(candidate.qrCode)
  }

  return (
    <>
      <PageHeader title="Contrôle de présence" description="Scannez le badge QR du participant ou saisissez son code manuellement." />
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Lecture du badge">
          <div className="flex flex-col gap-5">
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-navy text-navy-foreground">
              <div className={cn('flex size-40 items-center justify-center rounded-2xl border-2 border-dashed border-navy-foreground/50', scanning && 'border-primary')}>
                <ScanLine className={cn('size-12 text-navy-foreground/70', scanning && 'animate-pulse text-primary-foreground')} aria-hidden />
              </div>
              <p className="absolute bottom-3 text-xs text-navy-foreground/70" aria-live="polite">{scanning ? 'Lecture en cours…' : 'Caméra prête (simulation)'}</p>
            </div>
            <Button className="h-11" onClick={simulateScan} disabled={scanning}>
              <ScanLine aria-hidden />
              Simuler un scan
            </Button>
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                check(code)
              }}
            >
              <Label htmlFor="code" className="flex items-center gap-1.5"><Keyboard className="size-3.5" aria-hidden />Saisie manuelle du code</Label>
              <div className="flex gap-2">
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="UBMA-JSI26-1003-C42D" className="h-10 font-mono uppercase" />
                <Button type="submit" variant="outline" className="h-10 px-4">Vérifier</Button>
              </div>
            </form>
            <DemoNotice>
              Codes de test : <span className="font-mono">UBMA-JSI26-1003-C42D</span> (valide), <span className="font-mono">UBMA-JSI26-1001-7F3A</span> (déjà présent),{' '}
              <span className="font-mono">UBMA-CIIA27-1002-B91C</span> (paiement en attente).
            </DemoNotice>
          </div>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <section
            aria-live="assertive"
            className={cn(
              'flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border p-6 text-center',
              !last && 'border-dashed bg-surface',
              last?.ok && 'border-primary bg-primary text-primary-foreground',
              last && !last.ok && 'border-brand-red bg-brand-red/5',
            )}
          >
            {!last && <p className="text-sm text-muted-foreground">Le résultat de la vérification s’affichera ici.</p>}
            {last?.ok && last.registration && (
              <>
                <CheckCircle2 className="size-10" aria-hidden />
                <p className="font-heading text-xl font-bold">Présence enregistrée</p>
                <p className="text-sm">{last.registration.participantName} · {categoryLabels[last.registration.category]}</p>
                <p className="text-xs opacity-80">{last.registration.attendedAt}</p>
              </>
            )}
            {last && !last.ok && (
              <>
                <XCircle className="size-10 text-brand-red" aria-hidden />
                <p className="font-heading text-xl font-bold text-brand-red">Accès refusé</p>
                <p className="text-sm text-foreground">{last.reason}</p>
                {last.registration && <p className="text-xs text-muted-foreground">{last.registration.participantName}</p>}
              </>
            )}
          </section>
          <SectionCard title="Journal de la session">
            {log.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune vérification effectuée.</p>
            ) : (
              <ul className="-my-2 flex flex-col divide-y">
                {log.map((l, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 text-sm">
                    {l.ok ? <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden /> : <XCircle className="size-4 shrink-0 text-brand-red" aria-hidden />}
                    <span className="flex-1 truncate">{l.registration?.participantName ?? 'Code inconnu'}</span>
                    <span className="font-mono text-xs text-muted-foreground">{l.code}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </>
  )
}
