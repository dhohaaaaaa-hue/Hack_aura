import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';

/** Chargement d'une ressource avec état (loading / error) et rechargement. */
export function useApi<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!url);
  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try { setData(await api.get<T>(url)); setError(null); } catch (e) { setError(e as ApiError); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} — R6 Tableau de bord`; }, [title]);
}
