import 'server-only'

/** Appels serveur → API (rendu des pages publiques et métadonnées SEO). Renvoie null si l'API est indisponible. */
const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:4000').replace(/\/$/, '')

export async function serverFetch<T>(path: string, revalidate = 60): Promise<T | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/api${path}`, { next: { revalidate }, headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}
