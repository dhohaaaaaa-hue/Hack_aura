import type { FeeBounds } from './types'

/** Pas de négociation du tarif (DA). Le serveur revalide toujours le tarif proposé. */
export const PRICE_STEP = 10

/** Écart signé « −200 » / « +100 » ; vide si nul. */
export function signedDelta(delta: number | undefined, format: (n: number) => string = (n) => new Intl.NumberFormat('fr-DZ').format(n)) {
  if (!delta) return ''
  return `${delta > 0 ? '+' : '−'}${format(Math.abs(delta))}`
}

/** « 1 500 DA (−200) » — sans parenthèses si l'écart est nul. */
export function priceWithDelta(amount: number, delta: number | undefined, money: (n: number) => string, number?: (n: number) => string) {
  const d = signedDelta(delta, number)
  return d ? `${money(amount)} (${d})` : money(amount)
}

export function priceError(price: number, bounds: Pick<FeeBounds, 'min' | 'max'>): 'step' | 'range' | null {
  if (!Number.isInteger(price) || price % PRICE_STEP !== 0) return 'step'
  if (price < bounds.min || price > bounds.max) return 'range'
  return null
}
