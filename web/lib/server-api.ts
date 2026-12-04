import 'server-only'

const API_URL = process.env.API_URL ?? 'http://localhost:4000'

/** Lecture côté serveur (rendu SSR des pages publiques). */
export async function serverGet<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}/api${path}`, { cache: 'no-store' })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`API ${res.status} sur ${path}`)
  return (await res.json()) as T
}
