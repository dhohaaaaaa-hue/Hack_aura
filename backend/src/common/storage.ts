import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { prisma, type Db } from './prisma.js'

/**
 * Stockage de fichiers privé : disque local / volume Docker (« disk »), ou table FileBlob de PostgreSQL
 * (« db », par défaut sur Vercel dont le disque est éphémère). Les fichiers ne sont jamais
 * exposés par une URL statique : ils sont servis uniquement par des routes qui vérifient les droits.
 */
const root = () => path.resolve(config.storageDir)

function keyPath(key: string) {
  const p = path.resolve(root(), key)
  if (!p.startsWith(root() + path.sep)) throw new Error('Clé de stockage invalide')
  return p
}

export async function saveFile(
  input: { buffer: Buffer; originalName: string; mimeType: string; ownerId?: string | null; folder: string },
  db: Db = prisma,
) {
  const sha = crypto.createHash('sha256').update(input.buffer).digest('hex')
  const ext = path.extname(input.originalName).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin'
  const key = `${input.folder}/${new Date().getFullYear()}/${crypto.randomUUID()}${ext}`
  if (config.storageDriver === 'disk') {
    const full = keyPath(key)
    await fs.mkdir(path.dirname(full), { recursive: true })
    await fs.writeFile(full, input.buffer, { mode: 0o600 })
  }
  const stored = await db.storedFile.create({
    data: {
      storageKey: key,
      originalName: input.originalName.slice(0, 200),
      mimeType: input.mimeType,
      size: input.buffer.length,
      sha256: sha,
      ownerId: input.ownerId ?? null,
    },
  })
  if (config.storageDriver === 'db') await db.fileBlob.create({ data: { storageKey: key, data: new Uint8Array(input.buffer) } })
  return stored
}

export async function readFile(storageKey: string) {
  if (config.storageDriver === 'db') {
    const blob = await prisma.fileBlob.findUnique({ where: { storageKey } })
    if (blob) return Buffer.from(blob.data)
    // Fichier antérieur au passage en base : on tente encore le disque
  }
  return fs.readFile(keyPath(storageKey))
}

/** Valide la signature binaire d'un PDF (ne pas se fier au type MIME envoyé par le navigateur). */
export function isPdf(buffer: Buffer) {
  return buffer.subarray(0, 5).toString('latin1') === '%PDF-'
}

export function contentDisposition(filename: string, inline = false) {
  const safe = filename.replace(/[^\w.\- ]+/g, '_')
  return `${inline ? 'inline' : 'attachment'}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

// ─────────── URL signées et temporaires (CDC § 7, confidentialité) ───────────
//
// Les manuscrits sont servis par une URL signée (HMAC-SHA256) qui expire après quelques minutes.
// Le jeton ne contient ni chemin de stockage ni identité : uniquement l'identifiant du fichier
// stocké, le nom de téléchargement et l'échéance. Le droit d'accès est vérifié au moment où l'URL
// est émise ; l'évaluateur ne reçoit qu'une URL vers la copie anonymisée.

export const SIGNED_URL_TTL_SECONDS = 300

const signingKey = () => crypto.createHash('sha256').update(`${config.jwtSecret}:signed-files`).digest()

function sign(payload: string) {
  return crypto.createHmac('sha256', signingKey()).update(payload).digest('base64url')
}

export function signFileToken(fileId: string, downloadName: string, ttlSeconds = SIGNED_URL_TTL_SECONDS, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSeconds
  const payload = Buffer.from(JSON.stringify({ f: fileId, n: downloadName, e: exp })).toString('base64url')
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp * 1000) }
}

/** Vérifie la signature (comparaison à temps constant) et l'échéance. Renvoie null si invalide ou expiré. */
export function verifyFileToken(token: string, now = Date.now()): { fileId: string; name: string } | null {
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const expected = Buffer.from(sign(payload))
  const given = Buffer.from(sig)
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { f?: unknown; n?: unknown; e?: unknown }
    if (typeof data.f !== 'string' || typeof data.n !== 'string' || typeof data.e !== 'number') return null
    if (data.e * 1000 < now) return null
    return { fileId: data.f, name: data.n }
  } catch {
    return null
  }
}

export function signedFileUrl(fileId: string, downloadName: string) {
  const { token, expiresAt } = signFileToken(fileId, downloadName)
  return { url: `/api/files/${token}`, expiresAt: expiresAt.toISOString(), expiresInSeconds: SIGNED_URL_TTL_SECONDS }
}
