'use client'

import { Archive, BedDouble, BookOpen, Download, FileBarChart, Send } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Field, inputClass } from '@/components/ui'
import { api, ApiError, date, download, errorText } from '@/lib/api'
import { downloadSigned } from '@/lib/files'

interface PostEvent {
  eventOver: boolean
  manage: boolean
  accepted: number
  finals: number
  papers: Array<{ number: string; title: string; authors: string; theme: string; final: boolean }>
  proceedings: null | {
    pages: number
    papers: number
    reference: string
    generatedAt: string
    bib: { id: string; citation: string; at: string } | null
    asjp: { id: string; doi: string; at: string } | null
    reportSentAt: string | null
  }
  accommodation: { quota: number; booked: number; remaining: number; info: string }
}

/** Bonus M6 / M7 : hébergement, versions finales, livre d'actes, BIB, ASJP, rapport final. */
export function PostEventPanel({ eventId, slug }: { eventId: string; slug: string }) {
  const [d, setD] = useState<PostEvent | null>(null)
  const [hidden, setHidden] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [quota, setQuota] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      api<PostEvent>(`/events/${eventId}/post-event`).then(
        (x) => {
          setD(x)
          setQuota(String(x.accommodation.quota))
          setInfo(x.accommodation.info)
        },
        (e) => (e instanceof ApiError && e.status === 403 ? setHidden(true) : setMsg({ tone: 'error', text: errorText(e) })),
      ),
    [eventId],
  )
  useEffect(() => {
    load()
  }, [load])

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      setMsg({ tone: 'success', text: ok })
      await load()
    } catch (e) {
      setMsg({ tone: 'error', text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }

  if (hidden || !d) return null
  const p = d.proceedings
  return (
    <Card title="Hébergement et post-événement" description="Résidence universitaire, versions finales, livre d’actes, archivage BIB, indexation ASJP et rapport final.">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid gap-5">
        <section aria-labelledby="pe-heb">
          <h3 id="pe-heb" className="flex items-center gap-2 font-semibold">
            <BedDouble className="size-4 text-brand-700" aria-hidden /> Hébergement en résidence universitaire
          </h3>
          <p className="mt-1 text-sm text-muted">
            {d.accommodation.booked} place(s) réservée(s) sur {d.accommodation.quota} — {d.accommodation.remaining} disponible(s).
          </p>
          {d.manage && (
            <form
              className="mt-2 grid gap-2 sm:grid-cols-[120px_1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault()
                run(() => api(`/events/${eventId}/accommodation`, { method: 'PUT', body: { quota: Number(quota), info } }), 'Quota d’hébergement enregistré.')
              }}
            >
              <Field label="Places" htmlFor="pe-quota">
                <input id="pe-quota" type="number" min={0} className={inputClass} value={quota} onChange={(e) => setQuota(e.target.value)} />
              </Field>
              <Field label="Informations (résidence, navette…)" htmlFor="pe-info">
                <input id="pe-info" className={inputClass} value={info} onChange={(e) => setInfo(e.target.value)} />
              </Field>
              <Button type="submit" variant="secondary" disabled={busy}>
                Enregistrer
              </Button>
            </form>
          )}
        </section>

        <section aria-labelledby="pe-actes">
          <h3 id="pe-actes" className="flex items-center gap-2 font-semibold">
            <BookOpen className="size-4 text-brand-700" aria-hidden /> Livre d’actes
          </h3>
          <p className="mt-1 text-sm text-muted">
            {d.finals} version(s) finale(s) déposée(s) sur {d.accepted} communication(s) acceptée(s).
          </p>
          {d.papers.length > 0 && (
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line text-sm">
              {d.papers.map((x) => (
                <li key={x.number} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0">
                    <span className="font-mono text-xs text-brand-700">{x.number}</span> {x.title}
                    <span className="block text-xs text-muted">{x.authors}</span>
                  </span>
                  <Badge tone={x.final ? 'green' : 'amber'}>{x.final ? 'Version finale reçue' : 'En attente'}</Badge>
                </li>
              ))}
            </ul>
          )}
          {p && (
            <dl className="mt-3 grid gap-1 text-sm">
              <div>
                <dt className="inline text-muted">Généré le </dt>
                <dd className="inline">
                  {date(p.generatedAt, true)} — {p.papers} articles, {p.pages} pages, réf. <span className="font-mono">{p.reference}</span>
                </dd>
              </div>
              <div>
                <dt className="inline text-muted">BIB : </dt>
                <dd className="inline">{p.bib ? `${p.bib.id} — ${p.bib.citation}` : 'non archivé'}</dd>
              </div>
              <div>
                <dt className="inline text-muted">ASJP : </dt>
                <dd className="inline">{p.asjp ? `${p.asjp.id} — DOI ${p.asjp.doi} (indexation en cours)` : 'non transmis'}</dd>
              </div>
            </dl>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {d.manage && (
              <Button onClick={() => run(() => api(`/events/${eventId}/proceedings`, { method: 'POST' }), 'Livre d’actes généré.')} disabled={busy || d.finals === 0}>
                <BookOpen className="size-4" aria-hidden /> {p ? 'Régénérer les actes' : 'Générer le livre d’actes'}
              </Button>
            )}
            {p && (
              <Button variant="secondary" onClick={() => downloadSigned(`/events/${eventId}/proceedings/file-url`, `actes-${slug}.pdf`).catch((e) => setMsg({ tone: 'error', text: errorText(e) }))}>
                <Download className="size-4" aria-hidden /> Télécharger les actes
              </Button>
            )}
            {d.manage && p && !p.bib && (
              <Button variant="secondary" onClick={() => run(() => api(`/events/${eventId}/proceedings/bib`, { method: 'POST' }), 'Actes archivés dans BIB (simulation).')} disabled={busy}>
                <Archive className="size-4" aria-hidden /> Archiver dans BIB
              </Button>
            )}
            {d.manage && p?.bib && !p.asjp && (
              <Button variant="secondary" onClick={() => run(() => api(`/events/${eventId}/proceedings/asjp`, { method: 'POST' }), 'Actes transmis à ASJP (simulation).')} disabled={busy}>
                <Send className="size-4" aria-hidden /> Transmettre à ASJP
              </Button>
            )}
          </div>
        </section>

        <section aria-labelledby="pe-rapport">
          <h3 id="pe-rapport" className="flex items-center gap-2 font-semibold">
            <FileBarChart className="size-4 text-brand-700" aria-hidden /> Rapport final
          </h3>
          <p className="mt-1 text-sm text-muted">Bilan participatif, financier et scientifique, calculé automatiquement.{p?.reportSentAt && ` Envoyé le ${date(p.reportSentAt, true)}.`}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => download(`/events/${eventId}/final-report`, `rapport-final-${slug}.pdf`).catch((e) => setMsg({ tone: 'error', text: errorText(e) }))}>
              <Download className="size-4" aria-hidden /> Rapport final (PDF)
            </Button>
            {d.manage && (
              <Button
                onClick={() => run(() => api<{ sentTo: string[] }>(`/events/${eventId}/final-report/send`, { method: 'POST' }), 'Rapport final envoyé au doyen (N2) et au rectorat (N3).')}
                disabled={busy || !d.eventOver}
                title={d.eventOver ? undefined : 'Disponible après la fin de l’événement'}
              >
                <Send className="size-4" aria-hidden /> Envoyer à N2 et N3
              </Button>
            )}
          </div>
          {d.manage && !d.eventOver && <p className="mt-1 text-xs text-muted">L’envoi est possible après la fin de l’événement.</p>}
        </section>
      </div>
    </Card>
  )
}
