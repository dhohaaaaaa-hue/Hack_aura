'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Loader2, SearchCheck, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch, errorMessage } from '@/lib/api'
import { useLocale } from '@/components/i18n/locale-provider'
import { messages } from '@/lib/i18n'
import type { ParticipantCategory } from '@/lib/types'

interface Verification {
  valid: boolean
  code: string
  message?: string
  revoked?: boolean
  kind?: string
  kindLabel?: string
  holder?: string
  category?: string
  event?: string
  eventType?: string
  eventDates?: { start: string; end: string }
  location?: string
  attendanceDays?: number
  submission?: string
  issuedAt?: string
  issuer?: string
}

/** L'API renvoie la qualité en français : on la retraduit si possible. */
function categoryKey(label?: string) {
  return (Object.entries(messages.fr.categories) as [ParticipantCategory, [string, string]][]).find(([, v]) => v[0] === label)?.[0]
}

export function CertificateVerify() {
  const { t, locale, date, range } = useLocale()
  const v = t.verify
  const params = useSearchParams()
  const initial = params.get('code') ?? ''
  const [code, setCode] = useState(initial)
  const [state, setState] = useState<'idle' | 'loading' | 'found' | 'missing'>('idle')
  const [found, setFound] = useState<Verification | null>(null)
  const [message, setMessage] = useState('')
  const auto = useRef(false)

  async function run(value: string) {
    if (!value.trim()) return
    setState('loading')
    try {
      const res = await apiFetch<Verification>(`/public/verify/${encodeURIComponent(value.trim().toUpperCase())}`)
      setFound(res)
      setMessage(res.message ?? '')
      setState(res.valid ? 'found' : 'missing')
    } catch (err) {
      setFound(null)
      setMessage(errorMessage(err))
      setState('missing')
    }
  }

  // Arrivée depuis le QR code d'un document : vérification immédiate
  useEffect(() => {
    if (initial && !auto.current) {
      auto.current = true
      void run(initial)
    }
  }, [initial])

  function verify(e: React.FormEvent) {
    e.preventDefault()
    void run(code)
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={verify} className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs md:p-6">
        <Label htmlFor="cert-code">{v.code}</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input id="cert-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ATT-2026-XXXXXXXX" dir="ltr" className="h-11 font-mono uppercase" />
          <Button type="submit" className="h-11 px-5" disabled={state === 'loading'}>
            {state === 'loading' ? <Loader2 className="animate-spin" aria-hidden /> : <SearchCheck aria-hidden />}
            {v.submit}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{v.hint}</p>
      </form>

      <div aria-live="polite">
        {state === 'found' && found && (
          <div className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-primary/5 p-6">
            <div className="flex items-center gap-3">
              <BadgeCheck className="size-8 text-primary" aria-hidden />
              <div>
                <p className="font-heading text-lg font-bold text-primary">{v.authentic((found.kind && v.kinds[found.kind]) || (locale === 'fr' ? found.kindLabel : undefined) || v.document)}</p>
                <p className="text-xs text-muted-foreground">{v.issuedBy(locale === 'fr' && found.issuer ? found.issuer : t.common.university, found.issuedAt ? date(found.issuedAt.slice(0, 10)) : undefined)}</p>
              </div>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {found.holder && <div><dt className="text-xs text-muted-foreground">{v.holder}</dt><dd className="font-semibold">{found.holder}</dd></div>}
              {found.category && <div><dt className="text-xs text-muted-foreground">{v.quality}</dt><dd className="font-semibold">{(categoryKey(found.category) && t.categories[categoryKey(found.category)!][0]) || found.category}</dd></div>}
              {found.submission && <div><dt className="text-xs text-muted-foreground">{v.submission}</dt><dd lang="fr" className="font-semibold">{found.submission}</dd></div>}
              <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{v.event}</dt><dd lang="fr" className="font-semibold">{found.event}</dd></div>
              {found.eventDates && <div><dt className="text-xs text-muted-foreground">{v.dates}</dt><dd className="font-semibold">{range(found.eventDates.start, found.eventDates.end)}</dd></div>}
              {found.attendanceDays != null && <div><dt className="text-xs text-muted-foreground">{v.attendance}</dt><dd className="font-semibold">{v.days(found.attendanceDays)}</dd></div>}
              <div><dt className="text-xs text-muted-foreground">{v.code}</dt><dd dir="ltr" className="text-start font-mono font-semibold">{found.code}</dd></div>
            </dl>
            <p className="text-xs text-muted-foreground">{v.privacy}</p>
          </div>
        )}
        {state === 'missing' && (
          <div className="flex items-start gap-3 rounded-xl border-2 border-brand-red/40 bg-brand-red/5 p-6">
            <ShieldAlert className="size-7 shrink-0 text-brand-red" aria-hidden />
            <div>
              <p className="font-heading font-bold text-brand-red">{found?.revoked ? v.revoked : v.notFound}</p>
              {locale === 'fr' && message && !found?.revoked && message !== 'Aucun document ne correspond à ce code.' && <p className="text-sm text-muted-foreground">{message}</p>}
              <p className="text-sm leading-relaxed text-muted-foreground">{v.checkInput}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
