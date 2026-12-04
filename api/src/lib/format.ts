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
