'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, errorMessage } from './api'

/** Chargement d'une ressource de l'API avec états de chargement / erreur et rechargement manuel. */
export function useApi<T>(path: string | null, opts: { headers?: Record<string, string>; deps?: unknown[] } = {}) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<number | null>(null)
  const [loading, setLoading] = useState(!!path)
  const headersKey = JSON.stringify(opts.headers ?? {})
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!path) {
      setLoading(false)
      return
    }
    const id = ++seq.current
    setLoading(true)
    try {
      const res = await apiFetch<T>(path, { headers: JSON.parse(headersKey) })
      if (id === seq.current) {
        setData(res)
        setError(null)
        setStatus(200)
      }
    } catch (err) {
      if (id === seq.current) {
        setError(errorMessage(err))
        setStatus((err as { status?: number }).status ?? 0)
      }
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [path, headersKey])

  useEffect(() => {
    // Lancé hors du rendu synchrone de l'effet (évite les rendus en cascade).
    void Promise.resolve().then(load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, ...(opts.deps ?? [])])

  return { data, error, status, loading, reload: load, setData }
}
