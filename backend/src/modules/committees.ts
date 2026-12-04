import { Router } from 'express'
import { z } from 'zod'
import { fullName, hashPassword, randomToken, sha256 } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js'
import { route } from '../common/http.js'
import { notify } from '../common/notify.js'
import { canManageEvent, loadEventOr404 } from '../common/permissions.js'
import { uniqueMatricule } from '../common/matricule.js'
import { prisma } from '../common/prisma.js'

export const committeesRouter = Router()

async function assertCanManageCommittee(auth: Parameters<typeof canManageEvent>[0], eventId: string) {
  const ev = await loadEventOr404(eventId)
  const me = auth ? await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } }) : null
  if (!canManageEvent(auth, ev) && me?.role !== 'PRESIDENT') throw forbidden('Réservé à l’organisateur ou au président du comité.')
  return ev
}

async function listCommittee(eventId: string) {
  const rows = await prisma.committeeMember.findMany({
    where: { eventId },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    include: {
      user: { select: { id: true, firstName: true, lastName: true, title: true, email: true, expertise: true, institution: { select: { id: true, name: true, acronym: true } } } },
    },
  })
  const loads = await prisma.evaluatorAssignment.groupBy({
    by: ['evaluatorId'],
    where: { submission: { eventId } },
    _count: { _all: true },
  })
  return rows.map((m) => ({
    id: m.id,
    userId: m.userId,
    name: fullName(m.user),
    email: m.user.email,
    institution: m.user.institution?.name ?? '',
    institutionId: m.user.institution?.id,
    expertise: m.user.expertise,
    role: m.role === 'PRESIDENT' ? 'president' : 'membre',
    isExternal: m.isExternal,
    isEvaluator: m.isEvaluator,
    maxLoad: m.maxLoad,
    load: loads.find((l) => l.evaluatorId === m.userId)?._count._all ?? 0,
  }))
}

route(
  committeesRouter,
  '/events',
  { method: 'get', path: '/:id/committee', tags: ['M3 · Comité scientifique'], summary: 'Composition du comité scientifique (avec charge d’évaluation)', auth: true },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    const me = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } })
    if (!canManageEvent(auth, ev) && me?.role !== 'PRESIDENT') throw forbidden()
    return listCommittee(ev.id)
  },
)

route(
  committeesRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/committee',
    tags: ['M3 · Comité scientifique'],
    summary: 'Ajouter un membre (interne ou externe). Un compte est créé et une invitation envoyée si nécessaire.',
    auth: true,
    status: 201,
    body: z
      .object({
        userId: z.string().optional(),
        email: z.string().trim().toLowerCase().email().optional(),
        firstName: z.string().trim().max(80).optional(),
        lastName: z.string().trim().max(80).optional(),
        title: z.string().trim().max(20).optional(),
        institution: z.string().trim().max(200).optional(),
        role: z.enum(['president', 'membre']).default('membre'),
        isExternal: z.boolean().optional(),
        isEvaluator: z.boolean().default(true),
        maxLoad: z.coerce.number().int().min(1).max(50).optional(),
      })
      .refine((v) => v.userId || v.email, 'Indiquez un utilisateur existant ou une adresse e-mail.'),
  },
  async ({ auth, params, body, req }) => {
    const ev = await assertCanManageCommittee(auth, params.id)
    let user = body.userId
      ? await prisma.user.findUnique({ where: { id: body.userId }, include: { institution: true } })
      : await prisma.user.findUnique({ where: { email: body.email! }, include: { institution: true } })
    let invited = false
    if (!user) {
      if (!body.email || !body.firstName || !body.lastName || !body.institution) {
        throw badRequest('Nouveau membre : e-mail, prénom, nom et établissement sont requis.')
      }
      const inst = await prisma.institution.upsert({ where: { name: body.institution }, update: {}, create: { name: body.institution } })
      user = await prisma.user.create({
        data: {
          role: 'EXTERNAL',
          matricule: await uniqueMatricule('EXTERNAL', async (m) => !!(await prisma.user.findUnique({ where: { matricule: m } }))),
          email: body.email,
          firstName: body.firstName,
          lastName: body.lastName,
          title: body.title,
          institutionId: inst.id,
          passwordHash: await hashPassword(randomToken(24)),
          roles: { create: [{ role: 'PARTICIPANT' }] },
        },
        include: { institution: true },
      })
      invited = true
    }
    if (body.role === 'president' && (await prisma.committeeMember.findFirst({ where: { eventId: ev.id, role: 'PRESIDENT' } }))) {
      throw conflict('Le comité a déjà un président.')
    }
    const isExternal = body.isExternal ?? !user.institution?.isHost
    await prisma.committeeMember.create({
      data: { eventId: ev.id, userId: user.id, role: body.role === 'president' ? 'PRESIDENT' : 'MEMBER', isExternal, isEvaluator: body.isEvaluator, maxLoad: body.maxLoad },
    })
    await audit({ actorId: auth.user.id, action: 'committee.add', entity: 'event', entityId: ev.id, metadata: { userId: user.id, role: body.role }, ip: req.ip })
    let href = '/espace'
    if (invited) {
      const token = randomToken()
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 7 * 24 * 3600_000) } })
      href = `/reinitialiser-mot-de-passe?token=${token}`
    }
    await notify({
      userId: user.id,
      type: 'committee.invited',
      title: `Invitation au comité scientifique — ${ev.title}`,
      body: `Vous avez été désigné(e) ${body.role === 'president' ? 'président(e)' : 'membre'} du comité scientifique de « ${ev.title} ».` + (invited ? ' Activez votre compte en définissant votre mot de passe (lien valable 7 jours).' : ''),
      href,
    })
    return listCommittee(ev.id)
  },
)

route(
  committeesRouter,
  '/events',
  {
    method: 'patch',
    path: '/:id/committee/:memberId',
    tags: ['M3 · Comité scientifique'],
    summary: 'Modifier un membre (évaluateur oui/non, charge maximale)',
    auth: true,
    body: z.object({ isEvaluator: z.boolean().optional(), maxLoad: z.coerce.number().int().min(1).max(50).nullable().optional(), isExternal: z.boolean().optional() }),
  },
  async ({ auth, params, body }) => {
    const ev = await assertCanManageCommittee(auth, params.id)
    const m = await prisma.committeeMember.findFirst({ where: { id: params.memberId, eventId: ev.id } })
    if (!m) throw notFound()
    await prisma.committeeMember.update({ where: { id: m.id }, data: body })
    return listCommittee(ev.id)
  },
)

route(
  committeesRouter,
  '/events',
  { method: 'delete', path: '/:id/committee/:memberId', tags: ['M3 · Comité scientifique'], summary: 'Retirer un membre (impossible s’il a des évaluations assignées)', auth: true },
  async ({ auth, params }) => {
    const ev = await assertCanManageCommittee(auth, params.id)
    const m = await prisma.committeeMember.findFirst({ where: { id: params.memberId, eventId: ev.id } })
    if (!m) throw notFound()
    const assigned = await prisma.evaluatorAssignment.count({ where: { evaluatorId: m.userId, submission: { eventId: ev.id } } })
    if (assigned) throw conflict('Ce membre a des évaluations assignées : retirez d’abord ses assignations.')
    await prisma.committeeMember.delete({ where: { id: m.id } })
    return listCommittee(ev.id)
  },
)

route(
  committeesRouter,
  '/users',
  {
    method: 'get',
    path: '/search',
    tags: ['Utilisateurs'],
    summary: 'Rechercher un utilisateur (ajout au comité) — organisateurs et présidents',
    auth: true,
    query: z.object({ q: z.string().trim().min(2).max(100) }),
  },
  async ({ auth, query }) => {
    const president = await prisma.committeeMember.count({ where: { userId: auth.user.id, role: 'PRESIDENT' } })
    if (!president && !['ORGANIZER', 'LAB_DIRECTOR', 'ADMIN'].some((r) => auth.roles.has(r as never))) throw forbidden()
    const rows = await prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { email: { contains: query.q, mode: 'insensitive' } },
          { lastName: { contains: query.q, mode: 'insensitive' } },
          { firstName: { contains: query.q, mode: 'insensitive' } },
        ],
      },
      take: 20,
      include: { institution: true },
    })
    return rows.map((u) => ({ id: u.id, name: fullName(u), email: u.email, institution: u.institution?.name ?? '', expertise: u.expertise }))
  },
)
