import { remindUpcoming } from './modules/reviews.js'

/** Tâches automatiques (W2.3 : rappels et relances des évaluateurs), toutes les heures. */
export function startScheduler() {
  const tick = () => remindUpcoming().then((n) => n && console.log(`[relances] ${n} évaluateur(s) relancé(s)`)).catch((e) => console.error('[relances]', e))
  setTimeout(tick, 10_000)
  return setInterval(tick, 3600_000)
}
