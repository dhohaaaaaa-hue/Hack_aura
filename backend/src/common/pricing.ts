/**
 * Tarifs négociables : le participant choisit un tarif par pas de 10 DA, entre les bornes de sa catégorie.
 * Le montant dû est toujours recalculé ici, côté serveur : aucun montant envoyé par le navigateur n'est repris tel quel.
 */
import { unprocessable } from './errors.js'

export const PRICE_STEP = 10

interface FeeLike {
  amount: unknown
  minAmount?: unknown
  maxAmount?: unknown
}

export function feeBounds(fee: FeeLike) {
  const base = Number(fee.amount)
  const min = fee.minAmount == null ? base : Number(fee.minAmount)
  const max = fee.maxAmount == null ? base : Number(fee.maxAmount)
  return { base, min, max, negotiable: min < max }
}

export function resolvePrice(fee: FeeLike, requested?: number | null) {
  const { base, min, max } = feeBounds(fee)
  const price = requested ?? base
  if (!Number.isInteger(price) || price % PRICE_STEP !== 0) {
    throw unprocessable(`Le tarif doit être un multiple de ${PRICE_STEP} DA.`, { field: 'negotiatedPrice' })
  }
  if (price < min || price > max) {
    throw unprocessable(`Le tarif doit être compris entre ${formatDa(min)} et ${formatDa(max)}.`, { field: 'negotiatedPrice', min, max })
  }
  return { basePrice: base, negotiatedPrice: price, priceDelta: price - base, amount: price }
}

const nf = new Intl.NumberFormat('fr-FR')
export const formatDa = (n: number) => `${nf.format(n).replace(/\u202f|\u00a0/g, ' ')} DA`

/** Écart signé : « −200 », « +100 » ; chaîne vide si l'écart est nul. */
export function signedDelta(delta: number) {
  if (!delta) return ''
  return `${delta > 0 ? '+' : '−'}${nf.format(Math.abs(delta)).replace(/\u202f|\u00a0/g, ' ')}`
}

/** « Tarif : 1 500 DA (−200) » — sans parenthèses si l'écart est nul. */
export function priceLine(negotiated: number, delta: number) {
  const d = signedDelta(delta)
  return `Tarif : ${formatDa(negotiated)}${d ? ` (${d})` : ''}`
}

/** Validation des bornes saisies par l'organisateur. */
export function assertFeeBounds(amount: number, min?: number | null, max?: number | null) {
  const label = (n: number) => formatDa(n)
  for (const [v, name] of [[amount, 'Le tarif de base'], [min, 'Le tarif minimum'], [max, 'Le tarif maximum']] as const) {
    if (v != null && (!Number.isInteger(v) || v < 0 || v % PRICE_STEP !== 0)) throw unprocessable(`${name} doit être un multiple positif de ${PRICE_STEP} DA.`)
  }
  if (min != null && min > amount) throw unprocessable(`Le tarif minimum ne peut pas dépasser le tarif de base (${label(amount)}).`)
  if (max != null && max < amount) throw unprocessable(`Le tarif maximum ne peut pas être inférieur au tarif de base (${label(amount)}).`)
}
