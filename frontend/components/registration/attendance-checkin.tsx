'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertTriangle, Camera, CameraOff, CheckCircle2, Keyboard, Loader2, ScanLine, XCircle } from 'lucide-react'
import { DemoNotice, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { errorMessage } from '@/lib/api'
import { useApp, type ScanResult } from '@/lib/store'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'

type LogEntry = ScanResult & { code: string; at: string }

interface AttendanceEvent {
  id: string
  title: string
  startDate: string
  endDate: string
  confirmed: number
  present: number
}

/**
 * Lecture du QR code par la caméra : API native BarcodeDetector quand elle existe, sinon décodage jsQR des images
 * de la vidéo. Le code lu est envoyé au serveur qui vérifie inscription, paiement et doublon.
 */
function useQrScanner(onCode: (code: string) => void) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const [active, setActive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onCodeRef = useRef(onCode)
  useLayoutEffect(() => {
    onCodeRef.current = onCode
  }, [onCode])

  const stop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setActive(false)
  }, [])

  const start = useCallback(async () => {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Caméra indisponible sur ce navigateur (HTTPS requis). Utilisez la saisie manuelle.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      streamRef.current = stream
      const video = videoRef.current!
      video.srcObject = stream
      await video.play()
      setActive(true)
      const Detector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector
      const detector = Detector ? new Detector({ formats: ['qr_code'] }) : null
      const jsQR = detector ? null : (await import('jsqr')).default
      canvasRef.current ??= document.createElement('canvas')
      let lastScan = 0
      const tick = async (t: number) => {
        rafRef.current = requestAnimationFrame(tick)
        if (t - lastScan < 200 || video.readyState < 2) return
        lastScan = t
        let value: string | null = null
        try {
          if (detector) {
            const codes = await detector.detect(video)
            value = codes[0]?.rawValue ?? null
          } else if (jsQR) {
            const canvas = canvasRef.current!
            const w = video.videoWidth
            const h = video.videoHeight
            if (!w || !h) return
            canvas.width = w
            canvas.height = h
            const ctx = canvas.getContext('2d', { willReadFrequently: true })!
            ctx.drawImage(video, 0, 0, w, h)
            const img = ctx.getImageData(0, 0, w, h)
            value = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null
          }
        } catch {
          /* image illisible : on continue */
        }
        if (value) {
          const now = Date.now()
          // Anti-rebond : le même badge devant la caméra n'est envoyé qu'une fois toutes les 4 s
          if (value !== lastRef.current.code || now - lastRef.current.at > 4000) {
            lastRef.current = { code: value, at: now }
            onCodeRef.current(value)
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch (err) {
      stop()
      const name = (err as Error).name
      setError(name === 'NotAllowedError' ? 'Accès à la caméra refusé. Autorisez-le dans le navigateur ou utilisez la saisie manuelle.' : 'Impossible d’ouvrir la caméra.')
    }
  }, [stop])

  useEffect(() => stop, [stop])
  return { videoRef, active, error, start, stop }
}

export function AttendanceCheckin() {
  const { markAttendance } = useApp()
  const params = useSearchParams()
  const { data: events } = useApi<AttendanceEvent[]>('/attendance/events')
  const [eventId, setEventId] = useState(params.get('event') ?? '')
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [log, setLog] = useState<LogEntry[]>([])
  const { data: recent, reload: reloadRecent } = useApi<Array<{ id: string; name: string; category: string; eventTitle: string; checkedInAt: string }>>(
    `/attendance/recent${eventId ? `?eventId=${eventId}` : ''}`,
  )
  const last = log[0]
  const selected = events?.find((e) => e.id === eventId)

  const check = useCallback(
    async (value: string) => {
      const v = value.trim()
      if (!v) return
      setPending(true)
      try {
        const res = await markAttendance(v, eventId || undefined)
        setLog((l) => [{ ...res, code: res.participant?.badgeNumber ?? v.slice(0, 24), at: new Date().toISOString() }, ...l].slice(0, 12))
        if (res.ok) void reloadRecent()
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(res.ok ? 80 : [60, 60, 60])
      } catch (err) {
        setLog((l) => [{ ok: false, result: 'UNKNOWN' as const, message: errorMessage(err), code: v.slice(0, 24), at: new Date().toISOString() }, ...l].slice(0, 12))
      } finally {
        setPending(false)
        setCode('')
      }
    },
    [markAttendance, eventId, reloadRecent],
  )

  const scanner = useQrScanner(check)

  return (
    <>
      <PageHeader title="Contrôle de présence" description="Scannez le badge QR du participant ou saisissez son code manuellement." />
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Lecture du badge">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label htmlFor="att-event">Manifestation contrôlée</Label>
              <SimpleSelect
                id="att-event"
                value={eventId}
                onChange={setEventId}
                placeholder="Toutes mes manifestations"
                options={[{ value: '', label: 'Toutes mes manifestations' }, ...(events ?? []).map((e) => ({ value: e.id, label: e.title }))]}
              />
              {selected && (
                <p className="text-xs text-muted-foreground">
                  {selected.present} présent(s) sur {selected.confirmed} inscription(s) confirmée(s)
                </p>
              )}
            </div>
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-navy text-navy-foreground">
              <video ref={scanner.videoRef} className={cn('absolute inset-0 size-full object-cover', !scanner.active && 'hidden')} muted playsInline aria-label="Flux de la caméra" />
              <div className={cn('relative flex size-40 items-center justify-center rounded-2xl border-2 border-dashed border-navy-foreground/50', scanner.active && 'border-primary')}>
                {!scanner.active && <ScanLine className="size-12 text-navy-foreground/70" aria-hidden />}
              </div>
              <p className="absolute bottom-3 rounded bg-navy/70 px-2 text-xs text-navy-foreground/90" aria-live="polite">
                {pending ? 'Vérification…' : scanner.active ? 'Présentez le QR code du badge devant la caméra' : 'Caméra arrêtée'}
              </p>
            </div>
            {scanner.error && (
              <p className="flex items-start gap-2 text-sm text-brand-red" role="alert">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {scanner.error}
              </p>
            )}
            {scanner.active ? (
              <Button variant="outline" className="h-11" onClick={scanner.stop}>
                <CameraOff aria-hidden />
                Arrêter la caméra
              </Button>
            ) : (
              <Button className="h-11" onClick={scanner.start}>
                <Camera aria-hidden />
                Activer la caméra
              </Button>
            )}
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void check(code)
              }}
            >
              <Label htmlFor="code" className="flex items-center gap-1.5"><Keyboard className="size-3.5" aria-hidden />Saisie manuelle du code</Label>
              <div className="flex gap-2">
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="N° de badge ou référence (ex. CIIA20-AB12CD)" className="h-10 font-mono" />
                <Button type="submit" variant="outline" className="h-10 px-4" disabled={pending}>
                  {pending && <Loader2 className="animate-spin" aria-hidden />}
                  Vérifier
                </Button>
              </div>
            </form>
            <DemoNotice label="Info">
              Le badge PDF du participant contient le QR code à scanner ; le numéro de badge imprimé dessous peut être saisi manuellement. Une même
              personne ne peut être pointée qu’une fois par jour.
            </DemoNotice>
          </div>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <section
            aria-live="assertive"
            className={cn(
              'flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border p-6 text-center',
              !last && 'border-dashed bg-surface',
              last?.ok && 'border-primary bg-primary text-primary-foreground',
              last && !last.ok && last.result === 'ALREADY_CHECKED_IN' && 'border-amber-500 bg-amber-50',
              last && !last.ok && last.result !== 'ALREADY_CHECKED_IN' && 'border-brand-red bg-brand-red/5',
            )}
          >
            {!last && <p className="text-sm text-muted-foreground">Le résultat de la vérification s’affichera ici.</p>}
            {last?.ok && (
              <>
                <CheckCircle2 className="size-10" aria-hidden />
                <p className="font-heading text-xl font-bold">Présence enregistrée</p>
                {last.participant && <p className="text-sm">{last.participant.name} · {last.participant.category}</p>}
                {last.participant && <p className="text-xs opacity-80">{last.participant.institution}</p>}
                {last.checkedInAt && <p className="text-xs opacity-80">{new Date(last.checkedInAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>}
                {last.warning && <p className="text-xs font-medium">{last.warning}</p>}
              </>
            )}
            {last && !last.ok && (
              <>
                <XCircle className={cn('size-10', last.result === 'ALREADY_CHECKED_IN' ? 'text-amber-600' : 'text-brand-red')} aria-hidden />
                <p className={cn('font-heading text-xl font-bold', last.result === 'ALREADY_CHECKED_IN' ? 'text-amber-700' : 'text-brand-red')}>
                  {last.result === 'ALREADY_CHECKED_IN' ? 'Déjà enregistré' : 'Accès refusé'}
                </p>
                <p className="text-sm text-foreground">{last.message}</p>
                {last.participant && <p className="text-xs text-muted-foreground">{last.participant.name} · {last.participant.eventTitle}</p>}
              </>
            )}
          </section>
          <SectionCard title="Journal de la session">
            {log.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune vérification effectuée.</p>
            ) : (
              <ul className="-my-2 flex flex-col divide-y">
                {log.map((l, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 text-sm">
                    {l.ok ? <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden /> : <XCircle className="size-4 shrink-0 text-brand-red" aria-hidden />}
                    <span className="flex-1 truncate">{l.participant?.name ?? 'Code inconnu'}</span>
                    <span className="font-mono text-xs text-muted-foreground">{l.code}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
          {recent && recent.length > 0 && (
            <SectionCard title="Derniers pointages">
              <ul className="-my-2 flex flex-col divide-y">
                {recent.slice(0, 8).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="flex-1 truncate">{a.name} <span className="text-xs text-muted-foreground">· {a.category}</span></span>
                    <span className="text-xs text-muted-foreground">{new Date(a.checkedInAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      </div>
    </>
  )
}
