import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export type User = {
  id: number; login: string; email: string; first_name: string; last_name: string; role: string;
  role_code: string; role_label: string; title: string | null; institution: string | null; unit: string | null;
  enrollment_year: number | null; level: string | null;
};

type AuthCtx = { user: User | null; loading: boolean; setUser: (u: User | null) => void; logout: () => Promise<void>; refresh: () => Promise<void> };
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { setUser((await api.get<{ user: User }>('/auth/me')).user); } catch { setUser(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    refresh();
    const onUnauthorized = () => setUser(null);
    window.addEventListener('r6:unauthorized', onUnauthorized);
    return () => window.removeEventListener('r6:unauthorized', onUnauthorized);
  }, [refresh]);
  const logout = async () => { await api.post('/auth/logout'); setUser(null); };
  return <Ctx.Provider value={{ user, loading, setUser, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export const isOrganizer = (u: User | null) => !!u && ['teacher', 'lab_director'].includes(u.role);
export const isOversight = (u: User | null) => !!u && ['dept', 'dean', 'rector', 'ats', 'admin'].includes(u.role);
export const canScan = (u: User | null) => !!u && ['ats', 'teacher', 'lab_director', 'admin'].includes(u.role);
export const canSeeDirectory = (u: User | null) => !!u && ['dept', 'dean', 'rector', 'ats', 'admin', 'lab_director', 'teacher'].includes(u.role);
