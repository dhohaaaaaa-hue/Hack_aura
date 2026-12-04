import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message)
  }
}

export const badRequest = (m: string, d?: unknown) => new HttpError(400, 'BAD_REQUEST', m, d)
export const unauthorized = (m = 'Authentification requise.') => new HttpError(401, 'UNAUTHORIZED', m)
export const forbidden = (m = 'Accès refusé.') => new HttpError(403, 'FORBIDDEN', m)
export const notFound = (m = 'Ressource introuvable.') => new HttpError(404, 'NOT_FOUND', m)
export const conflict = (m: string, code = 'CONFLICT') => new HttpError(409, code, m)
export const unprocessable = (m: string) => new HttpError(422, 'BUSINESS_RULE', m)

/** Format d'erreur unique : { error: { code, message, details? } }. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  void _next
  if (err instanceof ZodError) {
    res.status(400).json({
      error: { code: 'VALIDATION', message: 'Données invalides.', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
    })
    return
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
    return
  }
  const e = err as { type?: string; code?: string; message?: string }
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Corps JSON invalide.' } })
    return
  }
  if (e?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'Fichier trop volumineux.' } })
    return
  }
  console.error(err)
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Erreur interne du serveur.' } })
}
