import crypto from 'node:crypto'

export const num = (d: { toString(): string } | null | undefined) => (d == null ? null : Number(d.toString()))
export const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)

export function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Code lisible sans caractères ambigus (0/O, 1/I). */
export function randomCode(n: number) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(n)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

export const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`

/** Jour calendaire à Alger (UTC+1, sans heure d'été). */
export const algiersDay = (d: Date) => new Date(d.getTime() + 3600_000).toISOString().slice(0, 10)
/** Contrôle des badges : pendant les jours de l'événement (heure d'Alger). */
export const isEventDay = (ev: { startDate: Date; endDate: Date }, now = new Date()) => algiersDay(now) >= day(ev.startDate)! && algiersDay(now) <= day(ev.endDate)!
/** Attestations : après le dernier jour de l'événement. */
export const isEventOver = (ev: { endDate: Date }, now = new Date()) => algiersDay(now) > day(ev.endDate)!
