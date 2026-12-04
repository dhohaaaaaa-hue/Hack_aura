export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Array<{ path: string; message: string }>,
  ) {
    super(message)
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

/** Appel de l'API (même origine) avec le cookie de session et l'en-tête anti-CSRF. */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; query?: Query; form?: FormData; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(`/api${withQuery(path, opts.query)}`, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    credentials: 'include',
    headers: { 'X-R6-Client': 'web', ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'HTTP', data?.error?.message ?? `Erreur ${res.status}`, data?.error?.details)
  return data as T
}

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Une erreur est survenue. Réessayez.')

/** Téléchargement d'un fichier (PDF, CSV) : l'URL peut être signée et temporaire. */
export async function download(path: string, fallbackName: string, headers: Record<string, string> = {}) {
  const res = await fetch(path.startsWith('/api') ? path : `/api${path}`, { credentials: 'include', headers: { 'X-R6-Client': 'web', ...headers } })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error?.code ?? 'HTTP', data?.error?.message ?? 'Téléchargement impossible.')
  }
  const blob = await res.blob()
  const cd = res.headers.get('content-disposition') ?? ''
  const name = decodeURIComponent(cd.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? fallbackName)
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export const money = (n: number | string) => `${new Intl.NumberFormat('fr-DZ', { maximumFractionDigits: 0 }).format(Number(n))} DA`
export const date = (d: string | Date | null | undefined, withTime = false) =>
  d ? new Intl.DateTimeFormat('fr-FR', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'long' }).format(new Date(d)) : '—'
