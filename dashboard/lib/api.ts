/**
 * Client de l'API partagée (même backend, même base, même session que le site).
 * Les requêtes partent vers /api à la racine de l'origine, avec le cookie httpOnly de la session :
 * aucun jeton ni rôle n'est stocké dans le navigateur, le périmètre est toujours recalculé par le serveur.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init: { method?: 'GET' | 'PUT' | 'POST'; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-R6-Client': 'dashboard' }
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK', 'Serveur injoignable. Réessayez dans un instant.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const e = data?.error as { code?: string; message?: string; details?: { issues?: Array<{ message?: string }> } | Array<{ message?: string }> } | undefined
    const issues = Array.isArray(e?.details) ? e?.details : e?.details?.issues
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, issues?.[0]?.message ?? e?.message ?? `Erreur ${res.status}`)
  }
  return data as T
}

/** Téléchargement protégé (cookie + en-tête), enregistré côté navigateur. */
export async function download(path: string, filename: string) {
  const res = await fetch(`/api${path}`, { credentials: 'include', headers: { 'X-R6-Client': 'dashboard' } })
  if (!res.ok) throw new ApiError(res.status, `HTTP_${res.status}`, 'Export impossible.')
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Pages du site principal (hors basePath /dashboard). */
export const SITE = {
  login: (next: string) => `/connexion?next=${encodeURIComponent(next)}`,
  space: '/espace',
}
