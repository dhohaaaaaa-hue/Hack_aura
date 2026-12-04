import { Router } from 'express'
import { notFound } from '../common/errors.js'
import { route } from '../common/http.js'
import { prisma } from '../common/prisma.js'
import { contentDisposition, readFile, verifyFileToken } from '../common/storage.js'

/** Téléchargement par URL signée et temporaire (émise par une route qui a vérifié les droits). */
export const filesRouter = Router()

route(
  filesRouter,
  '/files',
  {
    method: 'get',
    path: '/:token',
    tags: ['Fichiers'],
    summary: 'Télécharger un fichier par URL signée et temporaire (aucune session requise, 404 si signature invalide ou expirée)',
    auth: false,
    produces: 'pdf',
  },
  async ({ params, res }) => {
    const claim = verifyFileToken(params.token)
    if (!claim) throw notFound('Lien de téléchargement invalide ou expiré.')
    const stored = await prisma.storedFile.findUnique({ where: { id: claim.fileId } })
    if (!stored) throw notFound('Lien de téléchargement invalide ou expiré.')
    res.setHeader('Content-Type', stored.mimeType || 'application/octet-stream')
    res.setHeader('Content-Disposition', contentDisposition(claim.name))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.send(await readFile(stored.storageKey))
  },
)
