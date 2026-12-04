import { Router } from 'express'
import { z } from 'zod'
import { hasRole, requireRole } from '../common/auth.js'
import { route } from '../common/http.js'
import { visibleEventsWhere } from '../common/permissions.js'
import { prisma } from '../common/prisma.js'
import { day, eventTypeLabel } from '../common/serializers.js'

export const referentialRouter = Router()

route(
  referentialRouter,
  '/referential',
  { method: 'get', path: '/', tags: ['Référentiel'], summary: 'Établissements, facultés, départements et laboratoires', auth: false },
  async () => {
    const [institutions, faculties, departments, laboratories] = await Promise.all([
      prisma.institution.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, acronym: true, city: true, country: true, isHost: true } }),
      prisma.faculty.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
      prisma.department.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, facultyId: true } }),
      prisma.laboratory.findMany({ orderBy: { name: 'asc' }, include: { faculty: true } }),
    ])
    return {
      institutions,
      faculties,
      departments,
      laboratories: laboratories.map((l) => ({
        id: l.id,
        name: l.name,
        acronym: l.acronym,
        faculty: l.faculty.name,
        facultyId: l.facultyId,
        departmentId: l.departmentId,
        domain: l.domain ?? '',
        members: l.membersCount,
      })),
      eventTypes: Object.values(eventTypeLabel),
    }
  },
)

route(
  referentialRouter,
  '/public',
  { method: 'get', path: '/stats', tags: ['M2 · Pages publiques'], summary: 'Chiffres clés de la plateforme (page d’accueil)', auth: false },
  async () => {
    const [manifestations, participants, communications, laboratoires, types] = await Promise.all([
      prisma.event.count({ where: { status: 'APPROVED' } }),
      prisma.registration.count({ where: { status: { not: 'CANCELLED' } } }),
      prisma.submission.count({ where: { status: { not: 'WITHDRAWN' } } }),
      prisma.laboratory.count(),
      prisma.event.groupBy({ by: ['type'], where: { status: 'APPROVED' }, _count: { _all: true } }),
    ])
    const byType = Object.fromEntries(types.map((t) => [t.type, t._count._all]))
    return { manifestations, participants, communications, laboratoires, byType }
  },
)

route(
  referentialRouter,
  '/public',
  { method: 'get', path: '/announcements', tags: ['M2 · Pages publiques'], summary: 'Annonces générées à partir de l’activité réelle (publications, appels, résultats)', auth: false },
  async () => {
    const events = await prisma.event.findMany({ where: { status: 'APPROVED' }, orderBy: { publishedAt: 'desc' }, take: 12 })
    const items: Array<{ id: string; date: string; title: string; excerpt: string; tag: string; href: string }> = []
    for (const e of events) {
      if (e.cfpPublished && e.submissionDeadline && e.submissionDeadline >= new Date(new Date().toISOString().slice(0, 10))) {
        items.push({ id: `cfp-${e.id}`, date: day(e.updatedAt)!, tag: 'Appel à communications', title: `Appel à communications — ${e.title}`, excerpt: `Soumissions ouvertes jusqu’au ${e.submissionDeadline.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.`, href: `/manifestations/${e.slug}` })
      }
      if (e.publishedAt) {
        items.push({ id: `pub-${e.id}`, date: day(e.publishedAt)!, tag: 'Inscriptions', title: `Inscriptions ouvertes — ${e.title}`, excerpt: `${eventTypeLabel[e.type]} du ${e.startDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} : la page publique et les inscriptions sont en ligne.`, href: `/manifestations/${e.slug}` })
      }
    }
    return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4)
  },
)

route(
  referentialRouter,
  '/dashboard',
  { method: 'get', path: '/activity', tags: ['Tableau de bord'], summary: 'Activité mensuelle (soumissions et manifestations) sur 6 mois', auth: true },
  async ({ auth }) => {
    const months: Array<{ mois: string; manifestations: number; soumissions: number }> = []
    const now = new Date()
    const eventScope = visibleEventsWhere(auth)
    for (let i = 5; i >= 0; i--) {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1))
      const [manifestations, soumissions] = await Promise.all([
        prisma.event.count({ where: { AND: [eventScope, { createdAt: { gte: start, lt: end } }] } }),
        prisma.submission.count({ where: { createdAt: { gte: start, lt: end }, event: eventScope } }),
      ])
      const label = start.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' })
      months.push({ mois: label.charAt(0).toUpperCase() + label.slice(1), manifestations, soumissions })
    }
    return months
  },
)

route(
  referentialRouter,
  '/audit',
  {
    method: 'get',
    path: '/',
    tags: ['Audit'],
    summary: 'Journal d’audit (rectorat / admin, ou par entité pour les gestionnaires)',
    auth: true,
    query: z.object({ entity: z.string().optional(), entityId: z.string().optional(), limit: z.coerce.number().int().min(1).max(200).default(50) }),
  },
  async ({ auth, query }) => {
    if (!hasRole(auth, 'RECTORATE')) requireRole(auth, 'ADMIN')
    const rows = await prisma.auditLog.findMany({
      where: { entity: query.entity, entityId: query.entityId },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      include: { actor: { select: { firstName: true, lastName: true } } },
    })
    return rows.map((r) => ({ ...r, actor: r.actor ? `${r.actor.firstName} ${r.actor.lastName}` : 'système' }))
  },
)
