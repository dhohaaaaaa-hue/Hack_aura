import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { config } from '../config.js'
import { prisma } from '../db.js'
import type { Profile } from '../generated/prisma/client.js'
import { forbidden } from './errors.js'

export const SESSION_COOKIE = 'r6_session'

export interface CurrentUser {
  id: string
  email: string
  firstName: string
  lastName: string
  profile: Profile
  institutionId: string
  facultyId: string | null
  departmentId: string | null
  laboratoryId: string | null
  sessionId: string
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: CurrentUser
  }
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url')
export const hashPassword = (p: string) => bcrypt.hash(p, config.isTest ? 4 : 12)
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h)

export async function openSession(res: Response, userId: string) {
  const token = randomToken()
  const expiresAt = new Date(Date.now() + config.sessionHours * 3600_000)
  await prisma.session.create({ data: { userId, tokenHash: sha256(token), expiresAt } })
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.isProd, expires: expiresAt, path: '/' })
}

/** Lit la session (cookie httpOnly) ; le profil vient toujours de la base, jamais du navigateur. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[SESSION_COOKIE]
    if (token) {
      const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } })
      if (s && !s.revokedAt && s.expiresAt > new Date() && s.user.active) {
        const u = s.user
        req.user = {
          id: u.id,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          profile: u.profile,
          institutionId: u.institutionId,
          facultyId: u.facultyId,
          departmentId: u.departmentId,
          laboratoryId: u.laboratoryId,
          sessionId: s.id,
        }
      }
    }
    next()
  } catch (e) {
    next(e)
  }
}

/** Protection CSRF : un formulaire d'un autre site ne peut pas ajouter cet en-tête. */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  // Le webhook de paiement vient de la passerelle (serveur à serveur) : il est authentifié par signature HMAC.
  if (req.path === '/payments/webhook') return next()
  if (!req.get('x-r6-client')) return next(forbidden('En-tête X-R6-Client manquant (protection CSRF).'))
  next()
}
