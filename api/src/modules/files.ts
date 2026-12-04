import { Router } from 'express'
import { notFound } from '../lib/errors.js'
import { route } from '../lib/http.js'
import { contentDisposition, readFile, verifyFile } from '../lib/storage.js'

export const filesRouter = Router()

route(
  filesRouter,
  { method: 'get', path: '/files/:token', tag: 'Fichiers', summary: 'Téléchargement par URL signée et temporaire (5 min), émise après contrôle des droits', auth: false, produces: 'pdf' },
  async ({ params, res }) => {
    const claim = verifyFile(params.token)
    if (!claim) throw notFound('Lien de téléchargement invalide ou expiré.')
    const buf = await readFile(claim.storageKey).catch(() => null)
    if (!buf) throw notFound('Fichier introuvable.')
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(claim.name))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.send(buf)
  },
)
