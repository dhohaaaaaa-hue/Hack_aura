'use client'

import { useEffect, useState } from 'react'
import { api } from './api'

/** Lecture d'une route de l'API partagée ; se recharge quand l'URL change. */
export function useFetch<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string }>({ path: null, data: null, error: '' })
  useEffect(() => {
    if (!path) return
    let off = false
    api<T>(path)
      .then((data) => !off && setState({ path, data, error: '' }))
      .catch((e) => !off && setState({ path, data: null, error: (e as Error).message }))
    return () => {
      off = true
    }
  }, [path])
  const loading = state.path !== path
  return { data: loading ? null : state.data, error: loading ? '' : state.error, loading }
}

export const qs = (o: Record<string, string | number | null | undefined | false>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
