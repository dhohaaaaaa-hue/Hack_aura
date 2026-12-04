import crypto from 'node:crypto'
import type { AccountRole } from '../generated/prisma/client.js'

/**
 * Matricule unique de chaque compte (contrainte « User_matricule_format » en base) :
 * - étudiant : année universitaire sur 4 chiffres + 8 chiffres (ex. 202612345678) ;
 * - autres comptes : préfixe du profil + 8 chiffres aléatoires (ex. ENS48213907).
 */
export const STUDENT_MATRICULE_RE = /^(19|20)\d{10}$/
export const STAFF_MATRICULE_RE = /^(ENS|ATS|EXT|ADM)\d{8}$/

export function matriculePrefix(role: AccountRole) {
  if (role === 'ATS' || role === 'EVENTS_OFFICE') return 'ATS'
  if (role === 'EXTERNAL') return 'EXT'
  if (role === 'ADMIN') return 'ADM'
  return 'ENS'
}

const eightDigits = () => String(crypto.randomInt(0, 100_000_000)).padStart(8, '0')

/** Année universitaire en cours : de septembre à août (ex. 2026 pour 2026-2027). */
export function academicYear(d = new Date()) {
  return d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1
}

export function randomMatricule(role: AccountRole, year = academicYear()) {
  return role === 'STUDENT' ? `${year}${eightDigits()}` : `${matriculePrefix(role)}${eightDigits()}`
}

/** Tire un matricule libre (nouvel essai en cas de collision, très improbable). */
export async function uniqueMatricule(role: AccountRole, exists: (m: string) => Promise<boolean>, year?: number) {
  for (let i = 0; i < 20; i++) {
    const m = randomMatricule(role, year)
    if (!(await exists(m))) return m
  }
  throw new Error('Impossible de générer un matricule unique.')
}
