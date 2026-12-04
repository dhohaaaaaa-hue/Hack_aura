'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'

export type Access = 'full' | 'partial' | 'none'
export interface Me {
  id: string
  email: string
  firstName: string
  lastName: string
  profile: string
  profileLabel: string
  institution: string
  faculty: string | null
  department: string | null
  laboratory: string | null
  permissions: { events: Access; registrations: Access; canPropose: boolean; validateN2: boolean; validateN3: boolean; scanBadges: boolean; dashboard: boolean }
  eventRoles: Array<{ eventId: string; role: 'PRESIDENT' | 'EVALUATOR' | 'AUTHOR' }>
}

interface SessionValue {
  me: Me | null
  loading: boolean
  refresh: () => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<SessionValue>({ me: null, loading: true, refresh: async () => {}, logout: async () => {} })

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('/auth/me'))
    } catch {
      setMe(null)
    } finally {
      setLoading(false)
    }
  }, [])
  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    setMe(null)
  }, [])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])
  return <Ctx.Provider value={{ me, loading, refresh, logout }}>{children}</Ctx.Provider>
}

export const useSession = () => useContext(Ctx)

export const hasEventRole = (me: Me | null, role: 'PRESIDENT' | 'EVALUATOR' | 'AUTHOR') => !!me?.eventRoles.some((r) => r.role === role)
