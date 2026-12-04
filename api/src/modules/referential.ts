import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { forbidden } from '../lib/errors.js'
import { route } from '../lib/http.js'

export const referentialRouter = Router()

route(referentialRouter, { method: 'get', path: '/referential', tag: 'Référentiel', summary: 'Établissements, facultés, départements, laboratoires', auth: false }, async () => {
  const [institutions, faculties, departments, laboratories] = await Promise.all([
    prisma.institution.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, city: true } }),
    prisma.faculty.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.department.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, facultyId: true } }),
    prisma.laboratory.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, departmentId: true } }),
  ])
  return { institutions, faculties, departments, laboratories }
})

route(
  referentialRouter,
  {
    method: 'get',
    path: '/activity',
    tag: 'Journal',
    summary: 'Journal horodaté des actions (N2 : sa faculté, N3 et administrateur : tout)',
    auth: true,
    query: z.object({ entity: z.string().optional(), entityId: z.string().optional(), take: z.coerce.number().int().min(1).max(500).default(100) }),
  },
  async ({ user, query }) => {
    if (!['N2_FACULTY', 'N3_RECTORATE', 'ADMIN'].includes(user.profile)) throw forbidden()
    let entityIds: string[] | undefined
    if (user.profile === 'N2_FACULTY') {
      const events = await prisma.event.findMany({ where: { facultyId: user.facultyId ?? '-' }, select: { id: true } })
      entityIds = events.map((e) => e.id)
    }
    const rows = await prisma.activityLog.findMany({
      where: {
        ...(query.entity ? { entity: query.entity } : {}),
        ...(query.entityId ? { entityId: query.entityId } : {}),
        ...(entityIds ? { entity: 'event', entityId: { in: entityIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: query.take,
      include: { actor: { select: { firstName: true, lastName: true, profile: true } } },
    })
    return rows.map((r) => ({ id: r.id, at: r.createdAt, action: r.action, entity: r.entity, entityId: r.entityId, data: r.data, actor: r.actor ? `${r.actor.firstName} ${r.actor.lastName}` : 'Système' }))
  },
)

route(referentialRouter, { method: 'get', path: '/notifications', tag: 'Notifications', summary: 'Mes notifications', auth: true }, async ({ user }) =>
  prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
)

route(referentialRouter, { method: 'post', path: '/notifications/read', tag: 'Notifications', summary: 'Tout marquer comme lu', auth: true }, async ({ user }) => {
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } })
})
