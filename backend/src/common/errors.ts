import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import { Prisma } from '../generated/prisma/client.js'
import { MulterError } from 'multer'
import { config } from '../config.js'

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message)
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'BAD_REQUEST', message, details)
export const unauthorized = (message = 'Authentification requise.') => new HttpError(401, 'UNAUTHORIZED', message)
export const forbidden = (message = 'Accès refusé : vous n’avez pas les droits nécessaires.') => new HttpError(403, 'FORBIDDEN', message)
export const notFound = (message = 'Ressource introuvable.') => new HttpError(404, 'NOT_FOUND', message)
export const conflict = (message: string, details?: unknown) => new HttpError(409, 'CONFLICT', message, details)
export const unprocessable = (message: string, details?: unknown) => new HttpError(422, 'UNPROCESSABLE', message, details)

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
    return
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Certaines données sont invalides.',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    })
    return
  }
  if (err instanceof MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? `Fichier trop volumineux (maximum ${config.maxUploadMb >= 10 ? 10 : config.maxUploadMb} Mo).` : `Téléversement refusé (${err.code}).`
    res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } })
    return
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({ error: { code: 'CONFLICT', message: 'Cet enregistrement existe déjà.', details: err.meta } })
      return
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ressource introuvable.' } })
      return
    }
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Corps de requête JSON invalide.' } })
    return
  }
  console.error('[erreur]', err)
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Erreur interne du serveur.' } })
}
