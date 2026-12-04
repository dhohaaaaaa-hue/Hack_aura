/**
 * Fin d'une manifestation dans SON fuseau horaire : dernier jour (endDate) à l'heure de fin (endTime).
 * Sert à n'ouvrir les attestations qu'une fois la manifestation terminée.
 */

/** Décalage (ms) du fuseau `tz` par rapport à UTC à l'instant `at`. */
function tzOffsetMs(at: Date, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  )
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second)
  return asUtc - Math.floor(at.getTime() / 1000) * 1000
}

/** Convertit une date (AAAA-MM-JJ) et une heure (HH:MM) locales au fuseau `tz` en instant UTC. */
export function zonedTimeToUtc(ymd: string, hhmm: string, tz: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  const [h, mi] = hhmm.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, h, mi)
  // Deux passes pour les changements d'heure.
  let t = guess - tzOffsetMs(new Date(guess), tz)
  t = guess - tzOffsetMs(new Date(t), tz)
  return new Date(t)
}

export interface EventClock {
  endDate: Date
  endTime?: string | null
  timezone?: string | null
}

export function eventEndsAt(ev: EventClock) {
  return zonedTimeToUtc(ev.endDate.toISOString().slice(0, 10), ev.endTime || '18:00', ev.timezone || 'Africa/Algiers')
}

export const eventHasEnded = (ev: EventClock, now = new Date()) => now.getTime() >= eventEndsAt(ev).getTime()

export const CERTIFICATE_NOT_YET = 'Disponible après la fin de l’événement'

// ─────────── Délai de soumission d'une proposition ───────────

/** Date du jour (AAAA-MM-JJ) dans le fuseau donné. */
export function localToday(tz = 'Africa/Algiers', now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/**
 * Dernier jour où une proposition peut être soumise : un mois calendaire avant le début.
 * 10 février 2027 → 10 janvier 2027 ; 31 mars → 28 (ou 29) février.
 */
export function latestSubmissionDate(startDate: string) {
  const [y, m, d] = startDate.split('-').map(Number)
  const prevMonth = m === 1 ? 12 : m - 1
  const year = m === 1 ? y - 1 : y
  const lastDay = new Date(Date.UTC(year, prevMonth, 0)).getUTCDate()
  return `${year}-${String(prevMonth).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`
}

/** Vrai si une proposition débutant le `startDate` peut encore être soumise aujourd'hui. */
export function canSubmitBefore(startDate: string, today: string) {
  return today <= latestSubmissionDate(startDate)
}
