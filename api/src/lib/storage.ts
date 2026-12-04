import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'

/**
 * Stockage privé des fichiers (hors de tout dossier public). Les fichiers ne sont servis que par
 * URL signée (HMAC) et temporaire, émise par une route qui a vérifié les droits (CDC § 7).
 */
const root = () => path.resolve(config.storageDir)

function full(key: string) {
  const p = path.resolve(root(), key)
  if (!p.startsWith(root() + path.sep)) throw new Error('Clé de stockage invalide')
  return p
}

export async function saveFile(folder: string, buffer: Buffer, ext = '.pdf') {
  const key = `${folder}/${crypto.randomUUID()}${ext}`
  await fs.mkdir(path.dirname(full(key)), { recursive: true })
  await fs.writeFile(full(key), buffer, { mode: 0o600 })
  return key
}

export const readFile = (key: string) => fs.readFile(full(key))

export const isPdf = (b: Buffer) => b.subarray(0, 5).toString('latin1') === '%PDF-'

export const SIGNED_TTL_SECONDS = 300
const key = () => crypto.createHash('sha256').update(`${config.secret}:files`).digest()
const sign = (payload: string) => crypto.createHmac('sha256', key()).update(payload).digest('base64url')

/** Jeton opaque : clé de stockage, nom et échéance chiffrés (AES-GCM) puis signés (HMAC). */
export function signFile(storageKey: string, downloadName: string, ttl = SIGNED_TTL_SECONDS, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttl
  // La clé de stockage est chiffrée (AES-GCM) pour ne révéler aucun chemin.
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const enc = Buffer.concat([c.update(JSON.stringify({ k: storageKey, n: downloadName, e: exp }), 'utf8'), c.final()])
  const payload = Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url')
  return { url: `/api/files/${payload}.${sign(payload)}`, expiresAt: new Date(exp * 1000).toISOString() }
}

export function verifyFile(token: string, now = Date.now()): { storageKey: string; name: string } | null {
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const a = Buffer.from(sign(payload))
  const b = Buffer.from(sig)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const raw = Buffer.from(payload, 'base64url')
    const d = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12))
    d.setAuthTag(raw.subarray(12, 28))
    const data = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')) as { k: string; n: string; e: number }
    if (data.e * 1000 < now) return null
    return { storageKey: data.k, name: data.n }
  } catch {
    return null
  }
}

export function contentDisposition(name: string, inline = false) {
  const safe = name.replace(/[^\w.\- ]+/g, '_')
  return `${inline ? 'inline' : 'attachment'}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(name)}`
}
