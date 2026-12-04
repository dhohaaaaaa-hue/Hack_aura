import { Router } from 'express'
import { z } from 'zod'
import { config } from '../config.js'
import { prisma } from '../db.js'
import { randomToken, sha256 } from '../lib/auth.js'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { canManage } from '../lib/rbac.js'
import { loadEvent, serializeEvent } from './events.js'

/** Comité scientifique (EV-03) : membres internes et externes, président et évaluateurs, invitations. */
export const committeeRouter = Router()

const memberBody = z.object({
  email: z.string().trim().toLowerCase().email('E-mail invalide.'),
  role: z.enum(['PRESIDENT', 'EVALUATOR']),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  institution: z.string().trim().min(2).max(200).optional(),
})

route(
  committeeRouter,
  {
    method: 'post',
    path: '/events/:id/committee',
    tag: 'M1 · Comité scientifique',
    summary: 'Ajouter un membre. Personne inconnue : un compte externe est créé et une invitation lui est envoyée.',
    auth: true,
    body: memberBody,
    status: 201,
  },
  async ({ user, params, body }) => {
    const ev = await loadEvent(params.id)
    if (!canManage(user, ev)) throw forbidden('Seul l’organisateur constitue le comité.')
    let member = await prisma.user.findUnique({ where: { email: body.email }, include: { institution: true } })
    let invitationUrl: string | undefined
    if (!member) {
      if (!body.firstName || !body.lastName || !body.institution) throw badRequest('Personne inconnue : indiquez son prénom, son nom et son établissement pour l’inviter.')
      const inst = await prisma.institution.upsert({ where: { name: body.institution }, update: {}, create: { name: body.institution } })
      member = await prisma.user.create({ data: { email: body.email, firstName: body.firstName, lastName: body.lastName, profile: 'EXTERNAL', institutionId: inst.id }, include: { institution: true } })
    }
    if (await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: member.id } } })) throw conflict('Cette personne fait déjà partie du comité.')
    if (body.role === 'PRESIDENT' && ev.committee.some((m) => m.role === 'PRESIDENT')) throw conflict('Le comité a déjà un président.')
    const isExternal = !member.institution.isHost
    await prisma.committeeMember.create({ data: { eventId: ev.id, userId: member.id, role: body.role, isExternal } })

    if (!member.passwordHash) {
      const token = randomToken()
      await prisma.invitation.create({ data: { userId: member.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 14 * 86400_000) } })
      invitationUrl = `${config.publicUrl}/invitation?token=${token}`
    }
    const roleLabel = body.role === 'PRESIDENT' ? 'président(e)' : 'évaluateur / évaluatrice'
    await notify({
      userId: member.id,
      email: member.email,
      subject: `Invitation au comité scientifique — ${ev.title}`,
      body: `${user.firstName} ${user.lastName} vous invite comme ${roleLabel} du comité scientifique de « ${ev.title} ».${invitationUrl ? `\n\nActivez votre accès (lien valable 14 jours) : ${invitationUrl}` : '\n\nConnectez-vous à votre espace pour y accéder.'}`,
      link: '/espace',
    })
    await log({ actorId: user.id, action: 'committee.added', entity: 'event', entityId: ev.id, data: { member: member.email, role: body.role, external: isExternal } })
    const out = serializeEvent(await loadEvent(ev.id), user)
    // En démonstration, sans serveur d'e-mail, l'organisateur peut transmettre le lien lui-même.
    return { ...out, invitationUrl: config.isProd ? undefined : invitationUrl }
  },
)

route(
  committeeRouter,
  { method: 'delete', path: '/events/:id/committee/:memberId', tag: 'M1 · Comité scientifique', summary: 'Retirer un membre sans évaluation assignée', auth: true },
  async ({ user, params }) => {
    const ev = await loadEvent(params.id)
    if (!canManage(user, ev)) throw forbidden()
    const m = ev.committee.find((c) => c.id === params.memberId)
    if (!m) throw notFound('Membre introuvable.')
    if (await prisma.assignment.count({ where: { evaluatorId: m.userId, submission: { eventId: ev.id } } })) throw conflict('Ce membre a des évaluations assignées.')
    await prisma.committeeMember.delete({ where: { id: m.id } })
    await log({ actorId: user.id, action: 'committee.removed', entity: 'event', entityId: ev.id, data: { member: m.user.email } })
    return serializeEvent(await loadEvent(ev.id), user)
  },
)
