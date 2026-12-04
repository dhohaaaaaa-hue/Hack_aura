import type { Event, Prisma } from '../generated/prisma/client.js'
import { hasRole, type AuthContext } from './auth.js'
import { forbidden, notFound } from './errors.js'
import { prisma } from './prisma.js'

type EventScope = Pick<Event, 'id' | 'organizerId' | 'laboratoryId' | 'facultyId' | 'departmentId' | 'status'>

const scopeIds = (auth: AuthContext, role: 'DEAN' | 'LAB_DIRECTOR' | 'DEPARTMENT_HEAD') =>
  auth.scopes.filter((s) => s.role === role)

/** Organisateur de la manifestation, directeur du laboratoire porteur, ou admin. */
export function canManageEvent(auth: AuthContext | null, ev: EventScope) {
  if (!auth) return false
  if (auth.roles.has('ADMIN')) return true
  if (ev.organizerId === auth.user.id) return true
  return scopeIds(auth, 'LAB_DIRECTOR').some((s) => s.laboratoryId && s.laboratoryId === ev.laboratoryId)
}

/** Doyen compétent : faculté de la manifestation. */
export function isDeanOf(auth: AuthContext | null, ev: EventScope) {
  return !!auth && scopeIds(auth, 'DEAN').some((s) => s.facultyId === ev.facultyId)
}

/** Directeur du laboratoire porteur de la manifestation. */
export function isLabDirectorOf(auth: AuthContext | null, ev: Pick<EventScope, 'laboratoryId'>) {
  return !!auth && !!ev.laboratoryId && scopeIds(auth, 'LAB_DIRECTOR').some((s) => s.laboratoryId === ev.laboratoryId)
}

export const isRectorate = (auth: AuthContext | null) => hasRole(auth, 'RECTORATE')

/** Service des manifestations : consulte les dossiers soumis, sans pouvoir de décision. */
export const isEventsOffice = (auth: AuthContext | null) => hasRole(auth, 'EVENTS_OFFICE')

export function isDepartmentHeadOf(auth: AuthContext | null, ev: EventScope) {
  return !!auth && scopeIds(auth, 'DEPARTMENT_HEAD').some((s) => s.departmentId && s.departmentId === ev.departmentId)
}

/** Lecture du dossier administratif (non publié) d'une manifestation. */
export async function canViewEventFile(auth: AuthContext | null, ev: EventScope) {
  if (!auth) return false
  if (canManageEvent(auth, ev)) return true
  if (ev.status !== 'DRAFT' && (isDeanOf(auth, ev) || isRectorate(auth) || isDepartmentHeadOf(auth, ev) || isEventsOffice(auth))) return true
  if (ev.status === 'APPROVED' && hasRole(auth, 'ATS_AGENT')) return true
  const member = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } })
  return !!member && ev.status === 'APPROVED'
}

/** Filtre Prisma des manifestations visibles dans l'espace privé d'un utilisateur. */
export function visibleEventsWhere(auth: AuthContext): Prisma.EventWhereInput {
  if (auth.roles.has('ADMIN')) return {}
  const or: Prisma.EventWhereInput[] = [{ status: 'APPROVED' }, { organizerId: auth.user.id }]
  for (const s of scopeIds(auth, 'LAB_DIRECTOR')) if (s.laboratoryId) or.push({ laboratoryId: s.laboratoryId })
  for (const s of scopeIds(auth, 'DEAN')) if (s.facultyId) or.push({ facultyId: s.facultyId, status: { not: 'DRAFT' } })
  for (const s of scopeIds(auth, 'DEPARTMENT_HEAD'))
    if (s.departmentId) or.push({ departmentId: s.departmentId, status: { not: 'DRAFT' } })
  if (auth.roles.has('RECTORATE') || auth.roles.has('EVENTS_OFFICE')) or.push({ status: { not: 'DRAFT' } })
  return { OR: or }
}

export async function committeeRole(auth: AuthContext | null, eventId: string) {
  if (!auth) return null
  return prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId, userId: auth.user.id } } })
}

/** Président du comité scientifique de la manifestation (ou organisateur / admin). */
export async function assertCommitteeChair(auth: AuthContext, eventId: string) {
  const ev = await prisma.event.findUnique({ where: { id: eventId } })
  if (!ev) throw notFound('Manifestation introuvable.')
  const m = await committeeRole(auth, eventId)
  if (m?.role === 'PRESIDENT' || canManageEvent(auth, ev)) return ev
  throw forbidden('Réservé au président du comité scientifique ou à l’organisateur.')
}

/** Personnel autorisé à gérer l'accueil (ATS) ou organisateur de la manifestation. */
export function canManageAttendance(auth: AuthContext, ev: EventScope) {
  return hasRole(auth, 'ATS_AGENT') || canManageEvent(auth, ev)
}

export async function loadEventOr404(id: string) {
  const ev = await prisma.event.findFirst({ where: { OR: [{ id }, { slug: id }] } })
  if (!ev) throw notFound('Manifestation introuvable.')
  return ev
}
