import type { Event, Profile } from '../generated/prisma/client.js'
import { prisma } from '../db.js'
import type { CurrentUser } from './auth.js'
import { forbidden } from './errors.js'

/**
 * Matrice RBAC du CDC v6 (§ 3) : ✓ complet, ◎ partiel / lecture seule, ✗ aucun accès.
 *
 *  Module                            A1  A2  A3  N1  N2  N3  N4
 *  Création et gestion des événements ✗   ✓   ◎   ◎   ✓   ✓   ✓
 *  Inscriptions et paiements          ✓   ✓   ✓   ◎   ◎   ◎   ◎
 *
 * Les externes n'ont aucun rôle global : ils deviennent évaluateurs ou auteurs par événement.
 */
export type Access = 'full' | 'partial' | 'none'

export const MATRIX: Record<'events' | 'registrations', Record<Profile, Access>> = {
  events: {
    A1_STUDENT: 'none',
    A2_TEACHER: 'full',
    A3_ATS: 'partial',
    N1_DEPARTMENT: 'partial',
    N2_FACULTY: 'full',
    N3_RECTORATE: 'full',
    N4_LAB_DIRECTOR: 'full',
    EXTERNAL: 'none',
    ADMIN: 'full',
  },
  registrations: {
    A1_STUDENT: 'full',
    A2_TEACHER: 'full',
    A3_ATS: 'full',
    N1_DEPARTMENT: 'partial',
    N2_FACULTY: 'partial',
    N3_RECTORATE: 'partial',
    N4_LAB_DIRECTOR: 'partial',
    EXTERNAL: 'full',
    ADMIN: 'full',
  },
}

export const access = (module: keyof typeof MATRIX, p: Profile) => MATRIX[module][p]

/** Seuls l'enseignant (A2) et le directeur de laboratoire (N4) proposent un événement. */
export const canPropose = (u: CurrentUser) => ['A2_TEACHER', 'N4_LAB_DIRECTOR', 'ADMIN'].includes(u.profile)

/** L'organisateur gère son événement ; un directeur de laboratoire gère aussi ceux de son labo. */
export function canManage(u: CurrentUser, ev: Pick<Event, 'organizerId' | 'laboratoryId'>) {
  if (u.profile === 'ADMIN' || ev.organizerId === u.id) return true
  return u.profile === 'N4_LAB_DIRECTOR' && !!ev.laboratoryId && ev.laboratoryId === u.laboratoryId
}

/** Lecture des inscriptions d'un événement (◎ pour N1–N4, ✓ pour l'organisateur et l'ATS). */
export function canSeeRegistrations(u: CurrentUser, ev: Pick<Event, 'organizerId' | 'laboratoryId' | 'facultyId' | 'departmentId'>) {
  if (canManage(u, ev)) return true
  switch (u.profile) {
    case 'A3_ATS':
    case 'N3_RECTORATE':
      return true
    case 'N2_FACULTY':
      return u.facultyId === ev.facultyId
    case 'N1_DEPARTMENT':
      return !!u.departmentId && u.departmentId === ev.departmentId
  }
  return false
}

/** Lecture d'un dossier d'événement (hors page publique). */
export async function canRead(u: CurrentUser, ev: Pick<Event, 'id' | 'organizerId' | 'laboratoryId' | 'facultyId' | 'departmentId'>) {
  if (canManage(u, ev)) return true
  switch (u.profile) {
    case 'N3_RECTORATE':
    case 'A3_ATS':
      return true
    case 'N2_FACULTY':
      return u.facultyId === ev.facultyId
    case 'N1_DEPARTMENT':
      return !!u.departmentId && u.departmentId === ev.departmentId
  }
  return !!(await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: u.id } } }))
}

export async function assertRead(u: CurrentUser, ev: Parameters<typeof canRead>[1]) {
  if (!(await canRead(u, ev))) throw forbidden()
}

/** Rôles par événement (CDC § 3) : président, évaluateur, auteur. */
export async function eventRoles(userId: string) {
  const [committee, submissions] = await Promise.all([
    prisma.committeeMember.findMany({ where: { userId }, select: { eventId: true, role: true } }),
    prisma.submission.findMany({ where: { submitterId: userId }, select: { eventId: true }, distinct: ['eventId'] }),
  ])
  return [
    ...committee.map((c) => ({ eventId: c.eventId, role: c.role === 'PRESIDENT' ? 'PRESIDENT' : 'EVALUATOR' })),
    ...submissions.map((s) => ({ eventId: s.eventId, role: 'AUTHOR' })),
  ]
}
