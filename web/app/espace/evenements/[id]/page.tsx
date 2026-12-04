'use client'

import { ExternalLink, Pencil, Send } from 'lucide-react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { CommitteePanel } from '@/components/events/committee-panel'
import { CfpPanel } from '@/components/review/cfp-panel'
import { RegistrationsPanel } from '@/components/registration/registrations-panel'
import { PostEventPanel } from '@/components/postevent/post-event-panel'
import { EventTimeline } from '@/components/events/event-timeline'
import { ValidationPanel } from '@/components/events/validation-panel'
import { Alert, Badge, Button, ButtonLink, Card, PageTitle, Spinner } from '@/components/ui'
import { api, date, errorText, money } from '@/lib/api'
import { CATEGORY_LABELS, STATUS, type EventDto } from '@/lib/events'

function EventPageInner() {
  const { id } = useParams<{ id: string }>()
  const search = useSearchParams()
  const [ev, setEv] = useState<EventDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(search.get('soumis') ? 'Proposition soumise : le doyen (N2) est notifié. Accusé de réception envoyé.' : search.get('enregistre') ? 'Brouillon enregistré.' : null)
  useEffect(() => {
    api<EventDto>(`/events/${id}`).then(setEv, (e) => setError(errorText(e)))
  }, [id])

  if (error) return <Alert tone="error">{error}</Alert>
  if (!ev) return <Spinner />

  async function submit() {
    try {
      setEv(await api<EventDto>(`/events/${id}/submit`, { method: 'POST' }))
      setNotice('Proposition soumise : le doyen (N2) est notifié.')
    } catch (e) {
      setError(errorText(e))
    }
  }

  const p = ev.permissions
  return (
    <>
      <PageTitle
        title={ev.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS[ev.status].tone}>{STATUS[ev.status].label}</Badge>
            <span>
              {ev.typeLabel} · {ev.laboratory ?? ev.faculty}
            </span>
          </span>
        }
        actions={
          <>
            {ev.status === 'APPROVED' && (
              <ButtonLink href={`/evenements/${ev.slug}`} variant="secondary">
                <ExternalLink className="size-4" aria-hidden /> Page publique
              </ButtonLink>
            )}
            {p?.edit && (
              <ButtonLink href={`/espace/evenements/${ev.id}/modifier`} variant="secondary">
                <Pencil className="size-4" aria-hidden /> Modifier
              </ButtonLink>
            )}
            {p?.submit && (
              <Button onClick={submit}>
                <Send className="size-4" aria-hidden /> Soumettre au doyen
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-4">
        {notice && <Alert tone="success">{notice}</Alert>}
        {ev.status === 'REJECTED' && ev.rejectionReason && (
          <Alert tone="error">
            <strong>Dossier refusé.</strong> Motif : {ev.rejectionReason} — modifiez le dossier puis soumettez-le de nouveau.
          </Alert>
        )}
        {(p?.validateN2 || p?.validateN3) && (
          <ValidationPanel
            ev={ev}
            onDone={(e) => {
              setEv(e)
              setNotice('Décision enregistrée et notifiée à l’organisateur.')
            }}
          />
        )}
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="flex flex-col gap-4">
            <Card title="Dossier">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">Dates</dt>
                  <dd className="font-medium">
                    {date(ev.startDate)}
                    {ev.endDate !== ev.startDate && ` → ${date(ev.endDate)}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Lieu</dt>
                  <dd className="font-medium">{ev.location}</dd>
                </div>
                <div>
                  <dt className="text-muted">Organisateur</dt>
                  <dd className="font-medium">{ev.organizer.name}</dd>
                </div>
                <div>
                  <dt className="text-muted">Structure</dt>
                  <dd className="font-medium">{[ev.laboratory, ev.department, ev.faculty].filter(Boolean).join(' · ')}</dd>
                </div>
                <div>
                  <dt className="text-muted">Budget prévisionnel</dt>
                  <dd className="font-medium">{money(ev.budgetEstimated)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Budget alloué / code budgétaire</dt>
                  <dd className="font-medium">{ev.budgetAllocated !== null ? `${money(ev.budgetAllocated)} · ${ev.budgetCode}` : '—'}</dd>
                </div>
              </dl>
              <div className="mt-4 grid gap-3 text-sm">
                <div>
                  <h3 className="font-semibold">Présentation</h3>
                  <p className="mt-1 whitespace-pre-line text-muted">{ev.description}</p>
                </div>
                <div>
                  <h3 className="font-semibold">Objectifs</h3>
                  <p className="mt-1 whitespace-pre-line text-muted">{ev.objectives}</p>
                </div>
                {ev.resources && (
                  <div>
                    <h3 className="font-semibold">Ressources demandées</h3>
                    <p className="mt-1 whitespace-pre-line text-muted">{ev.resources}</p>
                  </div>
                )}
                <div>
                  <h3 className="font-semibold">Thèmes</h3>
                  <ul className="mt-1 flex flex-wrap gap-2">
                    {ev.themes.map((t) => (
                      <li key={t.id}>
                        <Badge>{t.name}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-semibold">Droits d’inscription</h3>
                  <p className="mt-1 text-muted">{(['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((c) => `${CATEGORY_LABELS[c]} : ${money(ev.fees[c])}`).join(' · ')}</p>
                </div>
              </div>
            </Card>
            <CommitteePanel ev={ev} onChange={setEv} />
            {p?.manage && ev.status === 'APPROVED' && <CfpPanel ev={ev} onSaved={() => api<EventDto>(`/events/${id}`).then(setEv)} />}
            {p?.registrations && ev.status === 'APPROVED' && <RegistrationsPanel eventId={ev.id} slug={ev.slug} canIssue={p.issueCertificates} />}
            {p?.registrations && ev.status === 'APPROVED' && <PostEventPanel eventId={ev.id} slug={ev.slug} />}
          </div>
          <Card title="Suivi de la validation">
            <EventTimeline ev={ev} />
            <p className="mt-4 text-xs text-muted">
              Historique complet dans le <Link href="/espace/journal" className="underline">journal</Link> (N2, N3).
            </p>
          </Card>
        </div>
      </div>
    </>
  )
}

export default function EventPage() {
  return (
    <Suspense>
      <EventPageInner />
    </Suspense>
  )
}
