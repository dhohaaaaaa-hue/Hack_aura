import { Router } from 'express'
import { z } from 'zod'
import { route } from '../common/http.js'
import { prisma } from '../common/prisma.js'

export const notificationsRouter = Router()

function relative(d: Date) {
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'À l’instant'
  if (diff < 3600) return `Il y a ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `Il y a ${Math.floor(diff / 3600)} h`
  if (diff < 172800) return 'Hier'
  if (diff < 7 * 86400) return `Il y a ${Math.floor(diff / 86400)} jours`
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}

route(
  notificationsRouter,
  '/notifications',
  {
    method: 'get',
    path: '/',
    tags: ['Notifications'],
    summary: 'Mes notifications (in-app)',
    auth: true,
    query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) }),
  },
  async ({ auth, query }) => {
    const [rows, unread] = await Promise.all([
      prisma.notification.findMany({ where: { userId: auth.user.id }, include: { event: { select: { id: true, title: true, slug: true } } }, orderBy: { createdAt: 'desc' }, take: query.limit }),
      prisma.notification.count({ where: { userId: auth.user.id, readAt: null } }),
    ])
    return {
      unread,
      items: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        href: n.href && !n.href.includes('token=') ? n.href : n.href?.split('?')[0],
        date: relative(n.createdAt),
        createdAt: n.createdAt.toISOString(),
        read: !!n.readAt,
        emailStatus: n.emailStatus,
        event: n.event ? { id: n.event.id, title: n.event.title, slug: n.event.slug } : undefined,
      })),
    }
  },
)

route(
  notificationsRouter,
  '/notifications',
  { method: 'post', path: '/read-all', tags: ['Notifications'], summary: 'Tout marquer comme lu', auth: true },
  async ({ auth }) => {
    await prisma.notification.updateMany({ where: { userId: auth.user.id, readAt: null }, data: { readAt: new Date() } })
    return { ok: true }
  },
)

route(
  notificationsRouter,
  '/notifications',
  { method: 'post', path: '/:id/read', tags: ['Notifications'], summary: 'Marquer une notification comme lue', auth: true },
  async ({ auth, params }) => {
    await prisma.notification.updateMany({ where: { id: params.id, userId: auth.user.id }, data: { readAt: new Date() } })
    return { ok: true }
  },
)
