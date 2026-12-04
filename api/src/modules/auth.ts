import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { config } from '../config.js'
import { prisma } from '../db.js'
import { checkPassword, hashPassword, openSession, SESSION_COOKIE, sha256 } from '../lib/auth.js'
import { badRequest, unauthorized } from '../lib/errors.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { access, canPropose, eventRoles } from '../lib/rbac.js'

export const authRouter = Router()

const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 10_000 : 20, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false })

export const PROFILE_LABELS: Record<string, string> = {
  A1_STUDENT: 'Étudiant (A1)',
  A2_TEACHER: 'Enseignant / organisateur (A2)',
  A3_ATS: 'Personnel ATS (A3)',
  N1_DEPARTMENT: 'Département (N1)',
  N2_FACULTY: 'Faculté — Doyen (N2)',
  N3_RECTORATE: 'Rectorat (N3)',
  N4_LAB_DIRECTOR: 'Directeur de laboratoire (N4)',
  EXTERNAL: 'Externe',
  ADMIN: 'Administrateur',
}

async function me(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { institution: true, faculty: true, department: true, laboratory: true } })
  return {
    id: u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    profile: u.profile,
    profileLabel: PROFILE_LABELS[u.profile],
    institution: u.institution.name,
    faculty: u.faculty?.name ?? null,
    department: u.department?.name ?? null,
    laboratory: u.laboratory?.name ?? null,
    permissions: {
      events: access('events', u.profile),
      registrations: access('registrations', u.profile),
      canPropose: canPropose({ ...u, sessionId: '' }),
      validateN2: u.profile === 'N2_FACULTY',
      validateN3: u.profile === 'N3_RECTORATE',
      scanBadges: u.profile === 'A3_ATS' || u.profile === 'ADMIN',
      dashboard: ['N1_DEPARTMENT', 'N2_FACULTY', 'N3_RECTORATE', 'ADMIN'].includes(u.profile),
    },
    eventRoles: await eventRoles(u.id),
  }
}

route(
  authRouter,
  {
    method: 'post',
    path: '/auth/login',
    tag: 'Authentification',
    summary: 'Connexion (e-mail + mot de passe) ; ouvre une session par cookie httpOnly',
    auth: false,
    pre: [loginLimiter],
    body: z.object({ email: z.string().trim().toLowerCase().email('E-mail invalide.'), password: z.string().min(1, 'Mot de passe requis.') }),
  },
  async ({ body, res }) => {
    const user = await prisma.user.findUnique({ where: { email: body.email } })
    if (!user || !user.active || !user.passwordHash || !(await checkPassword(body.password, user.passwordHash))) {
      throw unauthorized('E-mail ou mot de passe incorrect.')
    }
    await openSession(res, user.id)
    await log({ actorId: user.id, action: 'auth.login', entity: 'user', entityId: user.id })
    return me(user.id)
  },
)

route(authRouter, { method: 'post', path: '/auth/logout', tag: 'Authentification', summary: 'Déconnexion (révoque la session côté serveur)', auth: true }, async ({ user, res }) => {
  await prisma.session.update({ where: { id: user.sessionId }, data: { revokedAt: new Date() } })
  res.clearCookie(SESSION_COOKIE, { path: '/' })
})

route(authRouter, { method: 'get', path: '/auth/me', tag: 'Authentification', summary: 'Utilisateur connecté, profil, droits et rôles par événement', auth: true }, async ({ user }) => me(user.id))

route(
  authRouter,
  {
    method: 'post',
    path: '/auth/invitations/accept',
    tag: 'Authentification',
    summary: 'Membre externe invité : définit son mot de passe et ouvre sa session (EV-03)',
    auth: false,
    body: z.object({ token: z.string().min(10), password: z.string().min(8, 'Au moins 8 caractères.') }),
  },
  async ({ body, res }) => {
    const inv = await prisma.invitation.findUnique({ where: { tokenHash: sha256(body.token) } })
    if (!inv || inv.usedAt || inv.expiresAt < new Date()) throw badRequest('Invitation invalide ou expirée.')
    await prisma.$transaction([
      prisma.user.update({ where: { id: inv.userId }, data: { passwordHash: await hashPassword(body.password) } }),
      prisma.invitation.update({ where: { id: inv.id }, data: { usedAt: new Date() } }),
    ])
    await log({ actorId: inv.userId, action: 'invitation.accepted', entity: 'user', entityId: inv.userId })
    await openSession(res, inv.userId)
    return me(inv.userId)
  },
)

route(
  authRouter,
  {
    method: 'post',
    path: '/auth/register',
    tag: 'Authentification',
    summary: 'Création d’un compte externe (auteur ou participant hors université)',
    auth: false,
    pre: [loginLimiter],
    body: z.object({
      email: z.string().trim().toLowerCase().email('E-mail invalide.'),
      password: z.string().min(8, 'Au moins 8 caractères.'),
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().min(1).max(80),
      institution: z.string().trim().min(2).max(200),
    }),
    status: 201,
  },
  async ({ body, res }) => {
    if (await prisma.user.findUnique({ where: { email: body.email } })) throw badRequest('Un compte existe déjà avec cet e-mail.')
    const inst = await prisma.institution.upsert({ where: { name: body.institution }, update: {}, create: { name: body.institution } })
    const user = await prisma.user.create({
      data: { email: body.email, passwordHash: await hashPassword(body.password), firstName: body.firstName, lastName: body.lastName, profile: 'EXTERNAL', institutionId: inst.id },
    })
    await log({ actorId: user.id, action: 'auth.register', entity: 'user', entityId: user.id })
    await openSession(res, user.id)
    return me(user.id)
  },
)
