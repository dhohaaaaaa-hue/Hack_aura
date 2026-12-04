import { Router, type Response } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { notFound } from '../lib/errors.js'
import { day, fullName, num } from '../lib/format.js'
import { route } from '../lib/http.js'
import type { CurrentUser } from '../lib/auth.js'
import type { Prisma } from '../generated/prisma/client.js'
import { TYPE_LABELS } from './events.js'

/**
 * M2 — Pages publiques (EV-04). Seuls les événements validés par le rectorat (N3) sont visibles,
 * sans connexion. Aucune donnée interne (budget, avis, e-mails) n'est exposée.
 */
export const publicRouter = Router()

const include = {
  laboratory: { select: { name: true, code: true } },
  faculty: { select: { name: true } },
  organizer: { select: { firstName: true, lastName: true } },
  themes: { orderBy: { position: 'asc' } },
  fees: true,
  committee: { include: { user: { include: { institution: true } } }, orderBy: [{ role: 'asc' }, { createdAt: 'asc' }] },
  _count: { select: { registrations: true, submissions: true } },
} satisfies Prisma.EventInclude

type PublicEvent = Prisma.EventGetPayload<{ include: typeof include }>

export function cfpIsOpen(ev: { cfpOpen: boolean; submissionDeadline: Date | null }, now = new Date()) {
  return ev.cfpOpen && !!ev.submissionDeadline && ev.submissionDeadline > now
}

export function registrationIsOpen(ev: { endDate: Date; registrationDeadline: Date | null }, now = new Date()) {
  const limit = ev.registrationDeadline ?? ev.endDate
  return now.getTime() < limit.getTime() + 86400_000
}

function serialize(ev: PublicEvent) {
  const fee = (c: string) => num(ev.fees.find((f) => f.category === c)?.amount) ?? 0
  const cfpOpen = cfpIsOpen(ev)
  const regOpen = registrationIsOpen(ev)
  return {
    id: ev.id,
    slug: ev.slug,
    type: ev.type,
    typeLabel: TYPE_LABELS[ev.type],
    title: ev.title,
    titleEn: ev.titleEn,
    description: ev.description,
    descriptionEn: ev.descriptionEn,
    objectives: ev.objectives,
    location: ev.location,
    startDate: day(ev.startDate),
    endDate: day(ev.endDate),
    organizer: fullName(ev.organizer),
    laboratory: ev.laboratory?.name ?? null,
    laboratoryCode: ev.laboratory?.code ?? null,
    faculty: ev.faculty.name,
    themes: ev.themes.map((t) => ({ id: t.id, name: t.name })),
    fees: { PRESENTER: fee('PRESENTER'), ATTENDEE: fee('ATTENDEE'), STUDENT: fee('STUDENT') },
    importantDates: {
      submissionDeadline: ev.submissionDeadline,
      notificationDate: day(ev.notificationDate),
      registrationDeadline: day(ev.registrationDeadline),
      startDate: day(ev.startDate),
      endDate: day(ev.endDate),
    },
    cfp: { open: cfpOpen, format: ev.submissionFormat },
    program: ev.program || null,
    committee: ev.committee.map((m) => ({ name: fullName(m.user), institution: m.user.institution.name, role: m.role, isExternal: m.isExternal })),
    links: {
      submission: cfpOpen ? `/espace/soumissions/nouvelle?evenement=${ev.slug}` : null,
      registration: regOpen ? `/evenements/${ev.slug}/inscription` : null,
    },
    stats: { registrations: ev._count.registrations, submissions: ev._count.submissions },
  }
}

/** CDC § 7 performance : réponses anonymes en cache court (pic d'inscriptions), jamais pour un utilisateur connecté. */
function cache(res: Response, user: CurrentUser | null) {
  res.setHeader('Vary', 'Cookie')
  res.setHeader('Cache-Control', user ? 'private, no-store' : 'public, max-age=15, stale-while-revalidate=60')
}

route(
  publicRouter,
  {
    method: 'get',
    path: '/public/events',
    tag: 'M2 · Pages publiques',
    summary: 'Événements publiés (validés N3), sans connexion',
    auth: false,
    query: z.object({ upcoming: z.enum(['true', 'false']).optional(), q: z.string().trim().max(100).optional() }),
  },
  async ({ query, res, user }) => {
    const where: Prisma.EventWhereInput = { status: 'APPROVED' }
    if (query.upcoming === 'true') where.endDate = { gte: new Date(new Date().toISOString().slice(0, 10)) }
    if (query.q) where.OR = [{ title: { contains: query.q, mode: 'insensitive' } }, { description: { contains: query.q, mode: 'insensitive' } }]
    const rows = await prisma.event.findMany({ where, include, orderBy: { startDate: 'asc' } })
    cache(res, user)
    return rows.map(serialize)
  },
)

route(
  publicRouter,
  { method: 'get', path: '/public/events/:slug', tag: 'M2 · Pages publiques', summary: 'Page publique générée à partir des données de l’événement — 404 tant que le rectorat (N3) n’a pas validé', auth: false },
  async ({ params, res, user }) => {
    const ev = await prisma.event.findFirst({ where: { OR: [{ slug: params.slug }, { id: params.slug }], status: 'APPROVED' }, include })
    if (!ev) throw notFound('Cet événement n’existe pas ou n’est pas encore publié.')
    cache(res, user)
    return serialize(ev)
  },
)
