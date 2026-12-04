'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, ApiError, SITE } from './api'
import type { Me, Overview } from './types'

type State =
  | { status: 'loading' }
  | { status: 'forbidden'; me: Me; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; me: Me; data: Overview }

interface Ctx {
  state: State
  year: number | null
  setYear: (y: number | null) => void
  reload: () => void
  switchRole: (role: string) => Promise<void>
}

const DashboardContext = createContext<Ctx | null>(null)

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [year, setYear] = useState<number | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { user } = await api<{ user: Me | null }>('/auth/me')
        if (!user) {
          // Connexion unique : on passe par la page de connexion du site, puis retour ici.
          window.location.assign(SITE.login(window.location.pathname + window.location.search))
          return
        }
        try {
          const data = await api<Overview>(`/dashboard/overview${year ? `?year=${year}` : ''}`)
          if (!cancelled) setState({ status: 'ready', me: user, data })
        } catch (e) {
          if (cancelled) return
          if (e instanceof ApiError && e.status === 403) setState({ status: 'forbidden', me: user, message: e.message })
          else if (e instanceof ApiError && e.status === 401) window.location.assign(SITE.login(window.location.pathname))
          else setState({ status: 'error', message: (e as Error).message })
        }
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: (e as Error).message })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [year, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const switchRole = useCallback(async (role: string) => {
    await api('/auth/switch-role', { method: 'POST', body: { role } })
    setState({ status: 'loading' })
    setTick((t) => t + 1)
  }, [])

  return <DashboardContext.Provider value={{ state, year, setYear, reload, switchRole }}>{children}</DashboardContext.Provider>
}

export function useDashboard() {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard hors du DashboardProvider')
  return ctx
}

/** Données prêtes (les pages ne s'affichent que dans cet état). */
export function useOverview() {
  const { state } = useDashboard()
  if (state.status !== 'ready') throw new Error('Tableau de bord non chargé')
  return state
}
