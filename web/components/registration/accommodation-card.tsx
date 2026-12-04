'use client'

import { BedDouble } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Card, inputClass } from '@/components/ui'
import { api, errorText } from '@/lib/api'
import { keyHeaders } from '@/lib/registrations'

interface Availability {
  quota: number
  booked: number
  remaining: number
  info: string
  nightsMax: number
  mine: { nights: number; at: string } | null
}

/** M6 (bonus) : réservation d'une place en résidence universitaire, dans la limite du quota. */
export function AccommodationCard({ id, accessKey }: { id: string; accessKey: string }) {
  const [a, setA] = useState<Availability | null>(null)
  const [nights, setNights] = useState(2)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api<Availability>(`/registrations/${id}/accommodation`, { headers: keyHeaders(accessKey) }).then(setA, () => setA(null)), [id, accessKey])
  useEffect(() => {
    load()
  }, [load])
  if (!a || a.quota === 0) return null

  async function act(method: 'POST' | 'DELETE') {
    setBusy(true)
    setError(null)
    try {
      await api(`/registrations/${id}/accommodation`, { method, body: method === 'POST' ? { nights } : undefined, headers: keyHeaders(accessKey) })
      await load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Hébergement en résidence universitaire" description={a.info || undefined}>
      {error && <Alert tone="error">{error}</Alert>}
      {a.mine ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <BedDouble className="size-5" aria-hidden /> Place réservée pour {a.mine.nights} nuit(s).
          </p>
          <Button variant="secondary" onClick={() => act('DELETE')} disabled={busy}>
            Libérer ma place
          </Button>
        </div>
      ) : a.remaining > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-semibold">Nombre de nuits</span>
            <select className={inputClass} value={nights} onChange={(e) => setNights(Number(e.target.value))}>
              {Array.from({ length: a.nightsMax }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={() => act('POST')} disabled={busy}>
            <BedDouble className="size-4" aria-hidden /> Réserver une place
          </Button>
          <p className="w-full text-sm text-muted">
            {a.remaining} place(s) disponible(s) sur {a.quota}.
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">Toutes les places en résidence sont réservées ({a.quota} places).</p>
      )}
    </Card>
  )
}
