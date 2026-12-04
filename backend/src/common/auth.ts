import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import type { RoleCode, User, UserRole } from '../generated/prisma/client.js'
import { forbidden, HttpError } from './errors.js'
import { prisma } from './prisma.js'

export const SESSION_COOKIE = 'r6_session'

/** Rôles d'interface (identiques au type `Role` du frontend). */
export const UI_ROLES = [
  'admin',
  'organisateur',
  'directeur_labo',
  'chef_departement',
  'doyen',
  'rectorat',
  'president_comite',
  'evaluateur',
  'auteur',
  'participant',
  'agent_ats',
] as const
export type UiRole = (typeof UI_ROLES)[number]

const GLOBAL_TO_UI: Record<RoleCode, UiRole> = {
  ADMIN: 'admin',
  ORGANIZER: 'organisateur',
  LAB_DIRECTOR: 'directeur_labo',
  DEPARTMENT_HEAD: 'chef_departement',
  DEAN: 'doyen',
  RECTORATE: 'rectorat',
  ATS_AGENT: 'agent_ats',
  PARTICIPANT: 'participant',
}

export interface AuthContext {
  user: Pick<
    User,
    'id' | 'email' | 'firstName' | 'lastName' | 'title' | 'institutionId' | 'facultyId' | 'departmentId' | 'laboratoryId' | 'position'
  >
  roles: Set<RoleCode>
  scopes: UserRole[]
  sessionId: string
  activeRole: UiRole
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext
  }
}

// ─────────── Mots de passe ───────────

export const hashPassword = (pwd: string) => bcrypt.hash(pwd, 12)
export const verifyPassword = (pwd: string, hash: string) => bcrypt.compare(pwd, hash)

/** Politique : 8 caractères minimum, au moins une lettre et un chiffre. */
export function assertPasswordPolicy(pwd: string) {
  if (pwd.length < 8 || !/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) {
    throw new HttpError(400, 'WEAK_PASSWORD', 'Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre.')
  }
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url')

// ─────────── Rôles disponibles ───────────

/**
 * Calcule les rôles d'interface d'un utilisateur à partir des données serveur :
 * rôles globaux + rôles par manifestation (président / évaluateur du comité, auteur).
 */
export async function availableUiRoles(userId: string): Promise<UiRole[]> {
  const [roles, committee, submissions, registrations] = await Promise.all([
    prisma.userRole.findMany({ where: { userId } }),
    prisma.committeeMember.findMany({ where: { userId }, select: { role: true, isEvaluator: true } }),
    prisma.submission.count({ where: { submitterId: userId } }),
    prisma.registration.count({ where: { userId } }),
  ])
  const set = new Set<UiRole>(roles.map((r) => GLOBAL_TO_UI[r.role]))
  if (committee.some((c) => c.role === 'PRESIDENT')) set.add('president_comite')
  if (committee.some((c) => c.isEvaluator && c.role === 'MEMBER')) set.add('evaluateur')
  // Tout titulaire d'un compte peut soumettre une communication : l'espace auteur est proposé
  // aux participants et à quiconque a déjà soumis.
  if (submissions > 0 || set.has('participant')) set.add('auteur')
  if (registrations > 0) set.add('participant')
  return UI_ROLES.filter((r) => set.has(r))
}

const PRIORITY: UiRole[] = [
  'rectorat',
  'doyen',
  'chef_departement',
  'directeur_labo',
  'organisateur',
  'president_comite',
  'evaluateur',
  'agent_ats',
  'auteur',
  'participant',
  'admin',
]
export const defaultUiRole = (roles: UiRole[]) => PRIORITY.find((r) => roles.includes(r)) ?? 'participant'

// ─────────── Sessions (JWT + table Session pour la révocation) ───────────

export async function createSession(req: Request, res: Response, userId: string, activeRole: UiRole) {
  const expiresAt = new Date(Date.now() + config.sessionHours * 3600_000)
  const session = await prisma.session.create({
    data: {
      userId,
      activeRole,
      expiresAt,
      ip: req.ip,
      userAgent: req.get('user-agent')?.slice(0, 300),
    },
  })
  const token = jwt.sign({ sid: session.id }, config.jwtSecret, {
    subject: userId,
    expiresIn: config.sessionHours * 3600,
    algorithm: 'HS256',
  })
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.sessionHours * 3600_000,
    path: '/',
  })
  return session
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' })
}

/** Middleware : identifie l'utilisateur si un cookie (ou en-tête Bearer) valide est présent. */
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.get('authorization')
    const token: string | undefined =
      req.cookies?.[SESSION_COOKIE] ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined)
    if (!token) return next()
    let payload: jwt.JwtPayload
    try {
      payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload
    } catch {
      clearSessionCookie(res)
      return next()
    }
    const session = await prisma.session.findUnique({
      where: { id: String(payload.sid) },
      include: { user: { include: { roles: true } } },
    })
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.userId !== payload.sub || !session.user.isActive) {
      clearSessionCookie(res)
      return next()
    }
    const u = session.user
    req.auth = {
      user: {
        id: u.id,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        title: u.title,
        institutionId: u.institutionId,
        facultyId: u.facultyId,
        departmentId: u.departmentId,
        laboratoryId: u.laboratoryId,
        position: u.position,
      },
      roles: new Set(u.roles.map((r) => r.role)),
      scopes: u.roles,
      sessionId: session.id,
      activeRole: session.activeRole as UiRole,
    }
    next()
  } catch (err) {
    next(err)
  }
}

/**
 * Protection CSRF : toute requête modifiante authentifiée par cookie doit porter l'en-tête
 * `X-R6-Client` (impossible à forger depuis un autre site sans pré-requête CORS, refusée).
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  if (safe || !req.cookies?.[SESSION_COOKIE]) return next()
  if (!req.get('x-r6-client')) return next(forbidden('Requête refusée (protection CSRF).'))
  next()
}

export const hasRole = (auth: AuthContext | null | undefined, ...roles: RoleCode[]) =>
  !!auth && (auth.roles.has('ADMIN') || roles.some((r) => auth.roles.has(r)))

export function requireRole(auth: AuthContext, ...roles: RoleCode[]) {
  if (!hasRole(auth, ...roles)) throw forbidden()
}

export const scopeOf = (auth: AuthContext, role: RoleCode) => auth.scopes.find((s) => s.role === role)

export const fullName = (u: { title?: string | null; firstName: string; lastName: string }) =>
  [u.title, u.firstName, u.lastName].filter(Boolean).join(' ')
