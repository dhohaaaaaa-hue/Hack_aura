/**
 * Client HTTP de l'API R6 (backend Express + PostgreSQL).
 * Les appels passent par `/api` (réécrit par Next.js vers BACKEND_URL), avec le cookie de session httpOnly.
 * Aucune donnée sensible n'est stockée côté navigateur : le rôle et les droits sont toujours recalculés par le serveur.
 */

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '/api'
/** Taille maximale d'un fichier envoyé (Mo) : 4 sur Vercel (corps de requête limité à 4,5 Mo), 10 ailleurs. */
export const MAX_UPLOAD_MB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? 10)

export class ApiError extends Error {
  status: number
  code: string
  details?: unknown
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

type Query = Record<string, string | number | boolean | undefined | null>

function withQuery(path: string, query?: Query) {
  if (!query) return path
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  const s = qs.toString()
  return s ? `${path}${path.includes('?') ? '&' : '?'}${s}` : path
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Query
  headers?: Record<string, string>
  signal?: AbortSignal
}

export async function apiFetch<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET')
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData
  const headers: Record<string, string> = { Accept: 'application/json', 'X-R6-Client': 'web', ...opts.headers }
  if (opts.body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(`${API_BASE}${withQuery(path, opts.query)}`, {
      method,
      headers,
      credentials: 'include',
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
      signal: opts.signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, 'NETWORK', 'Serveur injoignable. Vérifiez votre connexion ou réessayez dans un instant.')
  }
  if (res.status === 204) return undefined as T
  const type = res.headers.get('content-type') ?? ''
  const data = type.includes('application/json') ? await res.json().catch(() => null) : null
  if (res.status === 413) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', `Fichier trop volumineux (maximum ${MAX_UPLOAD_MB} Mo).`)
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error
    throw new ApiError(res.status, e?.code ?? 'HTTP_' + res.status, e?.message ?? `Erreur ${res.status}`, e?.details)
  }
  return data as T
}

/** Message lisible pour un toast, y compris le premier champ invalide renvoyé par Zod. */
export function errorMessage(err: unknown, fallback = 'Une erreur est survenue.') {
  if (err instanceof ApiError) {
    const details = err.details as { issues?: Array<{ path?: string; message?: string }> } | Array<{ message?: string }> | undefined
    const issues = Array.isArray(details) ? details : details?.issues
    if (err.code === 'VALIDATION_ERROR' && issues?.length && issues[0].message) return issues[0].message
    return err.message
  }
  if (err instanceof Error && err.message) return err.message
  return fallback
}

/** URL d'un fichier servi par l'API (PDF, CSV) — téléchargé avec le cookie de session. */
export function fileUrl(path: string, query?: Query) {
  return `${API_BASE}${withQuery(path, query)}`
}

/** Télécharge un fichier protégé (cookie + en-tête) puis déclenche l'enregistrement côté navigateur. */
export async function downloadFile(path: string, fallbackName: string, opts: { query?: Query; headers?: Record<string, string> } = {}) {
  await downloadFrom(fileUrl(path, opts.query), fallbackName, { credentials: 'include', headers: { 'X-R6-Client': 'web', ...opts.headers } })
}

/**
 * Téléchargement par URL signée et temporaire : l'API vérifie les droits et renvoie `{ url }`
 * (valable quelques minutes), puis le fichier est récupéré à cette adresse, sans session.
 */
export async function downloadSigned(path: string, fallbackName: string, opts: { query?: Query } = {}) {
  const { url } = await apiFetch<{ url: string }>(path, { query: opts.query })
  await downloadFrom(url, fallbackName, { credentials: 'omit', referrerPolicy: 'no-referrer' })
}

async function downloadFrom(href: string, fallbackName: string, init: RequestInit) {
  const res = await fetch(href, init)
  if (res.status === 413) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', `Fichier trop volumineux (maximum ${MAX_UPLOAD_MB} Mo).`)
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error?.code ?? 'HTTP_' + res.status, data?.error?.message ?? `Téléchargement impossible (${res.status}).`)
  }
  const blob = await res.blob()
  const cd = res.headers.get('content-disposition') ?? ''
  const name = decodeURIComponent(cd.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? cd.match(/filename="?([^";]+)"?/)?.[1] ?? fallbackName)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
  pages: number
}

/**
 * Impression d'un PDF servi par l'API : le fichier est chargé (avec la session) dans un cadre invisible,
 * puis la boîte de dialogue d'impression du navigateur s'ouvre. Repli : ouverture dans un nouvel onglet.
 */
export async function printFile(path: string) {
  const res = await fetch(fileUrl(path), { credentials: 'include', headers: { 'X-R6-Client': 'web' } })
  if (res.status === 413) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', `Fichier trop volumineux (maximum ${MAX_UPLOAD_MB} Mo).`)
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error?.code ?? 'HTTP_' + res.status, data?.error?.message ?? `Impression impossible (${res.status}).`)
  }
  const url = URL.createObjectURL(await res.blob())
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  frame.title = 'Impression'
  frame.src = url
  frame.onload = () => {
    try {
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
    } catch {
      window.open(url, '_blank', 'noopener')
    }
    setTimeout(() => {
      frame.remove()
      URL.revokeObjectURL(url)
    }, 60_000)
  }
  document.body.appendChild(frame)
}
