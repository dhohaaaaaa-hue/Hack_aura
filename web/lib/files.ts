import { api, download } from './api'

/** Télécharge un fichier via son URL signée et temporaire. */
export async function downloadSigned(path: string, fallback: string) {
  const { url } = await api<{ url: string }>(path)
  await download(url, fallback)
}
