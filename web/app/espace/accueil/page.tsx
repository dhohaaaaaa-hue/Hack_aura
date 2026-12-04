'use client'

import { Camera, CameraOff, CheckCircle2, Search, ShieldAlert, XCircle } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Badge, Button, Card, PageTitle, Spinner, Stat, cx, inputClass } from '@/components/ui'
import { api, ApiError, date } from '@/lib/api'

interface ScanEvent {
  id: string
  title: string
  startDate: string
  endDate: string
  location: string
  today: boolean
  paid: number
  pending: number
  present: number
}
interface ScanResult {
  result: 'CHECKED_IN' | 'ALREADY' | 'UNPAID' | 'ERROR'
  message: string
  participant?: { name: string; institution: string; category: string; reference: string; event: string; transaction: string | null }
  checkedInAt?: string
  checkedInBy?: string | null
}
interface Row {
  id: string
  name: string
  institution: string
  reference: string
  categoryLabel: string
  status: string
  checkedInAt: string | null
}

const LOOK = {
  CHECKED_IN: { cls: 'border-emerald-600 bg-emerald-50', icon: CheckCircle2, color: 'text-emerald-800', title: 'Entrée autorisée' },
  ALREADY: { cls: 'border-sky-600 bg-sky-50', icon: CheckCircle2, color: 'text-sky-800', title: 'Déjà enregistré' },
  UNPAID: { cls: 'border-amber-500 bg-amber-50', icon: ShieldAlert, color: 'text-amber-900', title: 'Paiement non confirmé' },
  ERROR: { cls: 'border-red-600 bg-red-50', icon: XCircle, color: 'text-red-800', title: 'Badge refusé' },
}

/** Accueil des participants (ATS) : scan du QR Code des badges au téléphone, ou recherche par nom. */
function Reception() {
  const params = useSearchParams()
  const [events, setEvents] = useState<ScanEvent[] | null>(null)
  const [eventId, setEventId] = useState('')
  const [result, setResult] = useState<ScanResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState<'off' | 'on' | 'denied'>('off')
  const [manual, setManual] = useState('')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const lastRef = useRef({ text: '', at: 0 })
  const handled = useRef(false)

  const loadEvents = useCallback(
    () =>
      api<ScanEvent[]>('/checkin/events').then(
        (evs) => {
          setEvents(evs)
          setEventId((cur) => cur || evs.find((e) => e.today)?.id || evs[0]?.id || '')
        },
        (e) => setError(e instanceof ApiError ? e.message : 'Erreur de chargement.'),
      ),
    [],
  )
  useEffect(() => {
    loadEvents()
  }, [loadEvents])

  const check = useCallback(
    async (payload: { token?: string; registrationId?: string }) => {
      setBusy(true)
      try {
        const out = await api<ScanResult>('/checkin', { body: { ...payload, eventId: eventId || undefined } })
        setResult(out)
        if (navigator.vibrate) navigator.vibrate(out.result === 'CHECKED_IN' ? 120 : [80, 60, 80])
      } catch (e) {
        setResult({ result: 'ERROR', message: e instanceof ApiError ? e.message : 'Erreur réseau.' })
        if (navigator.vibrate) navigator.vibrate([200, 80, 200])
      } finally {
        setBusy(false)
        loadEvents()
      }
    },
    [eventId, loadEvents],
  )

  // Badge scanné avec l'appareil photo du téléphone : l'URL ouvre cette page avec ?badge=…
  useEffect(() => {
    const badge = params.get('badge')
    if (badge && events && !handled.current) {
      handled.current = true
      const t = setTimeout(() => check({ token: badge }), 0)
      return () => clearTimeout(t)
    }
  }, [params, events, check])

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setCamera('off')
  }, [])
  useEffect(() => stop, [stop])

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      streamRef.current = stream
      setCamera('on')
      const video = videoRef.current!
      video.srcObject = stream
      await video.play()
      const { default: jsQR } = await import('jsqr')
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const tick = () => {
        if (!streamRef.current) return
        if (video.readyState >= 2 && video.videoWidth) {
          const w = Math.min(640, video.videoWidth)
          const h = Math.round((video.videoHeight * w) / video.videoWidth)
          canvas.width = w
          canvas.height = h
          ctx.drawImage(video, 0, 0, w, h)
          const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
          const now = Date.now()
          // Le même badge n'est pas renvoyé pendant 4 s.
          if (code?.data && (code.data !== lastRef.current.text || now - lastRef.current.at > 4000)) {
            lastRef.current = { text: code.data, at: now }
            void check({ token: code.data })
          }
        }
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    } catch {
      setCamera('denied')
    }
  }

  useEffect(() => {
    if (!eventId || q.trim().length < 2) return
    const t = setTimeout(() => {
      api<{ items: Row[] }>(`/events/${eventId}/registrations`, { query: { q } }).then(
        (d) => setRows(d.items.slice(0, 8)),
        () => setRows([]),
      )
    }, 250)
    return () => clearTimeout(t)
  }, [eventId, q, result])

  const ev = events?.find((e) => e.id === eventId)
  const look = result ? LOOK[result.result] : null
  return (
    <>
      <PageTitle title="Accueil des participants" subtitle="Scannez le QR Code du badge : l’inscription et le paiement sont vérifiés, puis la présence est enregistrée." />
      {error && <Alert tone="error">{error}</Alert>}
      {!events ? (
        <Spinner />
      ) : events.length === 0 ? (
        <Alert tone="info">Aucun événement en cours ou à venir à contrôler.</Alert>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <label htmlFor="ev" className="text-sm font-semibold">
                Événement contrôlé
              </label>
              <select id="ev" className={cx(inputClass, 'mt-1')} value={eventId} onChange={(e) => setEventId(e.target.value)}>
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.today ? '● Aujourd’hui — ' : `${date(e.startDate)} — `}
                    {e.title}
                  </option>
                ))}
              </select>
              {ev && !ev.today && <p className="mt-2 text-sm text-amber-800">Cet événement n’a pas lieu aujourd’hui : les badges seront refusés.</p>}
              {ev && (
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <Stat label="Présents" value={ev.present} />
                  <Stat label="Payés" value={ev.paid} />
                  <Stat label="En attente" value={ev.pending} />
                </div>
              )}
            </Card>

            {result && look && (
              <div role="status" aria-live="assertive" className={cx('rounded-2xl border-4 p-5', look.cls)}>
                <p className={cx('flex items-center gap-2 text-xl font-bold', look.color)}>
                  <look.icon className="size-7" aria-hidden /> {look.title}
                </p>
                <p className="mt-1">{result.message}</p>
                {result.participant && (
                  <div className="mt-3">
                    <p className="text-2xl font-bold">{result.participant.name}</p>
                    <p className="text-muted">{result.participant.institution}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-sm">
                      <Badge tone="violet">{result.participant.category}</Badge>
                      <span className="font-mono">{result.participant.reference}</span>
                      {result.participant.transaction && <span className="font-mono text-muted">payé · {result.participant.transaction}</span>}
                    </div>
                    {result.result === 'ALREADY' && result.checkedInAt && (
                      <p className="mt-2 text-sm">
                        Entré le {date(result.checkedInAt, true)}
                        {result.checkedInBy && ` (enregistré par ${result.checkedInBy})`}.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <Card title="Scanner un badge">
              <div className={cx('relative overflow-hidden rounded-xl bg-black', camera === 'on' ? 'aspect-[4/3]' : 'hidden')}>
                <video ref={videoRef} playsInline muted className="size-full object-cover" aria-label="Aperçu de la caméra" />
                <div aria-hidden className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80" />
                {busy && <div className="absolute inset-x-0 bottom-0 bg-black/60 py-2 text-center text-sm text-white">Vérification…</div>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {camera === 'on' ? (
                  <Button variant="secondary" onClick={stop}>
                    <CameraOff className="size-4" aria-hidden /> Arrêter la caméra
                  </Button>
                ) : (
                  <Button onClick={start}>
                    <Camera className="size-4" aria-hidden /> Activer la caméra
                  </Button>
                )}
              </div>
              {camera === 'denied' && <p className="mt-2 text-sm text-red-700">Caméra indisponible ou refusée. Vous pouvez aussi scanner le badge avec l’appareil photo du téléphone, ou saisir le code ci-dessous.</p>}
              <form
                className="mt-4 flex flex-col gap-2 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (manual.trim()) check({ token: manual.trim() })
                }}
              >
                <label htmlFor="manual" className="sr-only">
                  Code du badge
                </label>
                <input id="manual" dir="ltr" autoComplete="off" className={inputClass} placeholder="Contenu du QR Code (lecteur USB ou saisie)" value={manual} onChange={(e) => setManual(e.target.value)} />
                <Button type="submit" variant="secondary" disabled={busy}>
                  Vérifier
                </Button>
              </form>
            </Card>
          </div>

          <Card title="Rechercher un participant" description="Badge oublié : retrouvez la personne par son nom.">
            <label className="relative block">
              <span className="sr-only">Nom, établissement ou référence</span>
              <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" aria-hidden />
              <input className={`${inputClass} ps-9`} placeholder="Nom, établissement, référence" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <ul className="mt-3 divide-y divide-line">
              {q.trim().length >= 2 &&
                rows.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{r.name}</span>
                      <span className="block truncate text-xs text-muted">
                        {r.categoryLabel} · {r.institution}
                      </span>
                    </span>
                    {r.checkedInAt ? (
                      <Badge tone="blue">Présent</Badge>
                    ) : r.status !== 'PAID' ? (
                      <Badge tone="amber">Non payé</Badge>
                    ) : (
                      <Button variant="secondary" onClick={() => check({ registrationId: r.id })} disabled={busy}>
                        Pointer
                      </Button>
                    )}
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <Reception />
    </Suspense>
  )
}
