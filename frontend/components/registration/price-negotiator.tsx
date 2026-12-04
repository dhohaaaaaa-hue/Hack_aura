'use client'

import { useId, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLocale } from '@/components/i18n/locale-provider'
import { PRICE_STEP, priceError, signedDelta } from '@/lib/pricing'
import type { FeeBounds } from '@/lib/types'

/**
 * Tarif négocié : tarif de base, puis « − [tarif] + » par pas de 10 DA entre les bornes de la catégorie.
 * La saisie manuelle n'est acceptée qu'en multiples de 10 ; le serveur revalide le tarif.
 */
export function PriceNegotiator({ bounds, value, onChange }: { bounds: FeeBounds; value: number; onChange: (v: number, valid: boolean) => void }) {
  const { t: all, money, number } = useLocale()
  const t = all.registration
  const id = useId()
  const [text, setText] = useState(String(value))
  // Resynchronise la saisie quand la valeur change de l'extérieur (changement de catégorie, boutons).
  const [prev, setPrev] = useState(value)
  if (prev !== value) {
    setPrev(value)
    setText(String(value))
  }
  const typed = text.trim() === '' ? NaN : Number(text)
  const error = Number.isNaN(typed) ? 'step' : priceError(typed, bounds)
  const message = error === 'step' ? t.errPriceStep : error === 'range' ? t.errPriceRange(money(bounds.min), money(bounds.max)) : null
  const current = error ? value : typed
  const delta = current - bounds.base

  const set = (v: number) => {
    const clamped = Math.min(bounds.max, Math.max(bounds.min, v))
    setText(String(clamped))
    setPrev(clamped)
    onChange(clamped, true)
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-surface p-4">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="text-muted-foreground">{t.basePrice}</span>
        <span className="font-semibold tabular-nums">{money(bounds.base)}</span>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-sm font-medium">{t.yourPrice}</label>
        <div className="flex items-center gap-2" dir="ltr">
          <Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label={t.decrease} disabled={current - PRICE_STEP < bounds.min} onClick={() => set(current - PRICE_STEP)}>
            <Minus aria-hidden />
          </Button>
          <Input
            id={id}
            inputMode="numeric"
            value={text}
            onChange={(e) => {
              const v = e.target.value.replace(/[^\d]/g, '')
              setText(v)
              const n = v === '' ? NaN : Number(v)
              const err = Number.isNaN(n) ? 'step' : priceError(n, bounds)
              onChange(err ? value : n, !err)
            }}
            aria-invalid={!!message}
            aria-describedby={`${id}-help`}
            className="h-10 text-center font-heading text-lg font-bold tabular-nums"
          />
          <Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label={t.increase} disabled={current + PRICE_STEP > bounds.max} onClick={() => set(current + PRICE_STEP)}>
            <Plus aria-hidden />
          </Button>
        </div>
        <p id={`${id}-help`} className={message ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
          {message ?? t.priceRange(money(bounds.min), money(bounds.max))}
        </p>
      </div>
      <div className="flex items-baseline justify-between gap-4 border-t pt-3 text-sm">
        <span className="font-medium">{t.priceLabel}</span>
        <span className="font-heading font-bold text-primary tabular-nums">
          {money(current)}
          {delta !== 0 && <span className="ms-1 text-muted-foreground" dir="ltr">({signedDelta(delta, number)})</span>}
        </span>
      </div>
    </div>
  )
}
