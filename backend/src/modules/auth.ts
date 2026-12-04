import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import {
  ACCOUNT_ROLE_LABEL,
  assertPasswordPolicy,
  MATRICULE_RE,
  availableUiRoles,
  clearSessionCookie,
  createSession,
  defaultUiRole,
  fullName,
  hashPassword,
  randomToken,
  sha256,
  UI_ROLES,
  verifyPassword,
  type AuthContext,
  type UiRole,
} from '../common/auth.js'
import { audit } from '../common/audit.js'
import { badRequest, conflict, forbidden, HttpError } from '../common/errors.js'
import { route } from '../common/http.js'
import { notify } from '../common/notify.js'
import { uniqueMatricule, STAFF_MATRICULE_RE } from '../common/matricule.js'
import { prisma } from '../common/prisma.js'
import { config } from '../config.js'

export const authRouter = Router()

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.authFailureLimit,
  // Seuls les échecs comptent : une démonstration qui change souvent de compte n'est pas bloquée.
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Trop de tentatives. Réessayez dans quelques minutes.' } },
})

/** Demandes de réinitialisation : toujours comptées (la réponse est identique, succès ou non). */
const resetRequestLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.isTest ? 1000 : 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Trop de demandes. Réessayez dans quelques minutes.' } },
})

const roleTitles: Record<UiRole, string> = {
  admin: 'Administrateur',
  organisateur: 'Organisateur',
  directeur_labo: 'Directeur de laboratoire',
  chef_departement: 'Chef de département',
  doyen: 'Doyen',
  rectorat: 'Président du rectorat',
  president_comite: 'Président scientifique',
  evaluateur: 'Évaluateur',
  auteur: 'Auteur',
  participant: 'Participant',
  agent_ats: 'Agent ATS',
  service_manifestations: 'Service des manifestations',
}

export async function profile(userId: string, activeRole: UiRole) {
  const u = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { institution: true, laboratory: true, faculty: true, department: true },
  })
  const roles = await availableUiRoles(userId)
  const affiliation =
    u.affiliation ??
    (u.laboratory?.acronym && u.department
      ? `${u.laboratory.acronym} – ${u.department.name}`
      : (u.laboratory?.name ?? u.faculty?.name ?? u.institution?.name ?? ''))
  return {
    id: u.id,
    name: fullName(u),
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    matricule: u.matricule,
    accountRole: u.role,
    accountRoleLabel: ACCOUNT_ROLE_LABEL[u.role],
    role: activeRole,
    roles,
    title: u.position ?? roleTitles[activeRole],
    affiliation,
    institution: u.institution?.name ?? '',
    initials: `${u.firstName[0] ?? ''}${u.lastName[0] ?? ''}`.toUpperCase(),
  }
}

/**
 * Identifiant de connexion : matricule étudiant (12 chiffres), e-mail (personnel et comptes externes)
 * ou matricule du personnel (ENS/ATS/EXT/ADM + 8 chiffres).
 */
export function parseIdentifier(raw: string): { kind: 'matricule'; value: string } | { kind: 'email'; value: string } | { kind: 'staff'; value: string } {
  const v = raw.trim()
  if (STAFF_MATRICULE_RE.test(v.toUpperCase())) return { kind: 'staff', value: v.toUpperCase() }
  if (v.includes('@')) {
    const email = v.toLowerCase()
    if (!z.string().email().safeParse(email).success) throw badRequest('Adresse e-mail invalide.', { field: 'identifier' })
    return { kind: 'email', value: email }
  }
  const digits = v.replace(/\s/g, '')
  if (!/^\d+$/.test(digits)) throw badRequest('Saisissez un matricule (12 chiffres) ou une adresse e-mail.', { field: 'identifier' })
  if (!MATRICULE_RE.test(digits)) {
    throw badRequest('Le matricule comporte 12 chiffres : l’année sur 4 chiffres suivie de 8 chiffres (ex. 202312345678).', { field: 'identifier' })
  }
  const year = Number(digits.slice(0, 4))
  if (year < 1960 || year > new Date().getFullYear() + 1) {
    throw badRequest('Les 4 premiers chiffres du matricule doivent correspondre à une année valide.', { field: 'identifier' })
  }
  return { kind: 'matricule', value: digits }
}

const DUMMY_HASH = '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv'

route(
  authRouter,
  '/auth',
  {
    method: 'post',
    path: '/login',
    tags: ['Authentification'],
    summary: 'Connexion : matricule (étudiant) ou e-mail (personnel) + mot de passe. Le rôle est lu en base, jamais fourni par le client.',
    auth: false,
    pre: [loginLimiter],
    body: z
      .object({
        identifier: z.string().trim().min(1).max(160).optional(),
        /** Ancien champ, accepté pour compatibilité. */
        email: z.string().trim().max(160).optional(),
        password: z.string().min(1).max(200),
        /** Espace souhaité : appliqué seulement s'il est attribué à l'utilisateur. */
        role: z.enum(UI_ROLES).optional(),
      })
      .refine((b) => b.identifier || b.email, { message: 'Identifiant obligatoire.', path: ['identifier'] }),
  },
  async ({ req, res, body }) => {
    const id = parseIdentifier((body.identifier ?? body.email)!)
    const user =
      id.kind === 'email'
        ? await prisma.user.findUnique({ where: { email: id.value } })
        : await prisma.user.findUnique({ where: { matricule: id.value } })
    // Comparaison effectuée même si l'utilisateur n'existe pas (pas de fuite par le temps de réponse).
    const ok = await verifyPassword(body.password, user?.passwordHash ?? DUMMY_HASH)
    const generic = id.kind === 'email' ? 'Adresse e-mail ou mot de passe incorrect.' : 'Matricule ou mot de passe incorrect.'
    if (!user || !ok || !user.isActive) throw new HttpError(401, 'INVALID_CREDENTIALS', generic)
    // Chaque profil a son identifiant : matricule pour les étudiants, e-mail pour le personnel.
    if (id.kind === 'email' && user.role === 'STUDENT') {
      throw new HttpError(401, 'USE_MATRICULE', 'Les étudiants se connectent avec leur matricule.')
    }
    if ((id.kind === 'matricule' && user.role !== 'STUDENT') || (id.kind === 'staff' && user.role === 'STUDENT')) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', generic)
    }
    const roles = await availableUiRoles(user.id)
    const active = body.role && roles.includes(body.role) ? body.role : defaultUiRole(roles, user.role)
    await createSession(req, res, user.id, active)
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    await audit({ actorId: user.id, action: 'auth.login', entity: 'user', entityId: user.id, ip: req.ip, metadata: { via: id.kind } })
    return { user: await profile(user.id, active) }
  },
)

route(
  authRouter,
  '/auth',
  { method: 'post', path: '/logout', tags: ['Authentification'], summary: 'Déconnexion (révoque la session)', auth: false },
  async ({ res, auth }) => {
    if (auth) await prisma.session.update({ where: { id: auth.sessionId }, data: { revokedAt: new Date() } })
    clearSessionCookie(res)
    return { ok: true }
  },
)

route(
  authRouter,
  '/auth',
  { method: 'get', path: '/me', tags: ['Authentification'], summary: 'Utilisateur connecté (null si anonyme)', auth: false },
  async ({ auth }) => ({ user: auth ? await profile(auth.user.id, auth.activeRole) : null }),
)

route(
  authRouter,
  '/auth',
  {
    method: 'post',
    path: '/switch-role',
    tags: ['Authentification'],
    summary: 'Changer d’espace (rôle d’interface) — vérifié côté serveur',
    auth: true,
    body: z.object({ role: z.enum(UI_ROLES) }),
  },
  async ({ auth, body }) => {
    const roles = await availableUiRoles(auth.user.id)
    if (!roles.includes(body.role)) throw forbidden('Ce rôle ne vous est pas attribué.')
    await prisma.session.update({ where: { id: auth.sessionId }, data: { activeRole: body.role } })
    return { user: await profile(auth.user.id, body.role) }
  },
)

route(
  authRouter,
  '/auth',
  {
    method: 'post',
    path: '/register',
    tags: ['Authentification'],
    summary: 'Créer un compte externe (auteur, participant). Les comptes étudiants et du personnel sont créés par l’université.',
    auth: false,
    pre: [loginLimiter],
    body: z.object({
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().min(1).max(80),
      email: z.string().trim().toLowerCase().email().max(160),
      password: z.string().max(200),
      institution: z.string().trim().min(2).max(200),
      title: z.string().trim().max(20).optional(),
      phone: z.string().trim().max(30).optional(),
    }),
    status: 201,
  },
  async ({ req, res, body }) => {
    assertPasswordPolicy(body.password)
    if (await prisma.user.findUnique({ where: { email: body.email } })) {
      throw conflict('Un compte existe déjà avec cette adresse e-mail.')
    }
    const institution = await prisma.institution.upsert({
      where: { name: body.institution },
      update: {},
      create: { name: body.institution, kind: 'OTHER' },
    })
    const user = await prisma.user.create({
      data: {
        role: 'EXTERNAL',
        matricule: await uniqueMatricule('EXTERNAL', async (m) => !!(await prisma.user.findUnique({ where: { matricule: m } }))),
        email: body.email,
        affiliation: body.institution,
        passwordHash: await hashPassword(body.password),
        firstName: body.firstName,
        lastName: body.lastName,
        title: body.title || null,
        phone: body.phone,
        institutionId: institution.id,
        roles: { create: [{ role: 'PARTICIPANT' }] },
      },
    })
    await audit({ actorId: user.id, action: 'auth.register', entity: 'user', entityId: user.id, ip: req.ip })
    await notify({
      userId: user.id,
      type: 'account.created',
      title: 'Bienvenue sur la plateforme des manifestations scientifiques',
      body: `Bonjour ${user.firstName}, votre compte a été créé. Vous pouvez soumettre des communications et vous inscrire aux manifestations.`,
      href: '/espace',
    })
    await createSession(req, res, user.id, 'auteur')
    return { user: await profile(user.id, 'auteur') }
  },
)

route(
  authRouter,
  '/auth',
  {
    method: 'post',
    path: '/forgot-password',
    tags: ['Authentification'],
    summary: 'Demander un lien de réinitialisation (réponse identique que le compte existe ou non)',
    auth: false,
    pre: [resetRequestLimiter],
    body: z.object({ email: z.string().trim().toLowerCase().email() }),
  },
  async ({ body }) => {
    const user = await prisma.user.findUnique({ where: { email: body.email } })
    if (user?.isActive) {
      const token = randomToken()
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 60 * 60_000) },
      })
      await notify({
        userId: user.id,
        type: 'auth.reset',
        title: 'Réinitialisation de votre mot de passe',
        body: 'Une demande de réinitialisation a été effectuée. Le lien ci-dessous est valable 1 heure. Ignorez ce message si vous n’êtes pas à l’origine de la demande.',
        href: `/reinitialiser-mot-de-passe?token=${token}`,
      })
    }
    return { ok: true, message: 'Si un compte correspond à cette adresse, un e-mail de réinitialisation a été envoyé.' }
  },
)

route(
  authRouter,
  '/auth',
  {
    method: 'post',
    path: '/reset-password',
    tags: ['Authentification'],
    summary: 'Définir un nouveau mot de passe à l’aide du jeton reçu par e-mail',
    auth: false,
    pre: [loginLimiter],
    body: z.object({ token: z.string().min(20).max(200), password: z.string().max(200) }),
  },
  async ({ body }) => {
    assertPasswordPolicy(body.password)
    const rec = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(body.token) } })
    if (!rec || rec.usedAt || rec.expiresAt < new Date()) throw badRequest('Lien de réinitialisation invalide ou expiré.')
    await prisma.$transaction([
      prisma.user.update({ where: { id: rec.userId }, data: { passwordHash: await hashPassword(body.password) } }),
      prisma.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
      // Toutes les sessions ouvertes sont révoquées après un changement de mot de passe.
      prisma.session.updateMany({ where: { userId: rec.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ])
    await audit({ actorId: rec.userId, action: 'auth.password_reset', entity: 'user', entityId: rec.userId })
    return { ok: true }
  },
)

route(
  authRouter,
  '/auth',
  {
    method: 'post',
    path: '/change-password',
    tags: ['Authentification'],
    summary: 'Changer son mot de passe',
    auth: true,
    body: z.object({ currentPassword: z.string(), newPassword: z.string().max(200) }),
  },
  async ({ auth, body }) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } })
    if (!(await verifyPassword(body.currentPassword, user.passwordHash))) throw badRequest('Mot de passe actuel incorrect.')
    assertPasswordPolicy(body.newPassword)
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.newPassword) } })
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null, id: { not: auth.sessionId } },
      data: { revokedAt: new Date() },
    })
    return { ok: true }
  },
)

export type { AuthContext }
