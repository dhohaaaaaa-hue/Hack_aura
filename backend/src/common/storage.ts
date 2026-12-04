import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { prisma, type Db } from './prisma.js'

/**
 * Stockage de fichiers privé (disque local / volume Docker). Les fichiers ne sont jamais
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
  const full = keyPath(key)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, input.buffer, { mode: 0o600 })
  return db.storedFile.create({
    data: {
      storageKey: key,
      originalName: input.originalName.slice(0, 200),
      mimeType: input.mimeType,
      size: input.buffer.length,
      sha256: sha,
      ownerId: input.ownerId ?? null,
    },
  })
}

export async function readFile(storageKey: string) {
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
