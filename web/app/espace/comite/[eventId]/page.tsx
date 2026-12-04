'use client'

import { BellRing, ChevronDown, Shuffle } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ReviewCard } from '@/components/review/review-cards'
import { Alert, Badge, Button, Card, inputClass, PageTitle, Spinner, Stat } from '@/components/ui'
import { api, date, errorText } from '@/lib/api'
import { DECISIONS, SUB_STATUS, type SubmissionDto } from '@/lib/submissions'

interface Board {
  event: { id: string; title: string; reviewDeadline: string | null; reviewersPerSubmission: number; submissionDeadline: string | null }
  progress: { submissions: number; reviewsExpected: number; reviewsDone: number; late: number; decided: number; accepted: number; rejected: number; minorRevision: number; understaffed: number }
  lateReviews: Array<{ submission: string; evaluator: string }>
  submissions: SubmissionDto[]
}

function Decide({ s, onDone }: { s: SubmissionDto; onDone: () => void }) {
  const [decision, setDecision] = useState('ACCEPTED')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function go() {
    try {
      await api(`/submissions/${s.id}/decision`, { body: { decision, note } })
      onDone()
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <div className="mt-3 grid gap-2 rounded-lg bg-surface p-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
      {error && (
        <div className="sm:col-span-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <select aria-label={`Décision pour ${s.number}`} className={inputClass} value={decision} onChange={(e) => setDecision(e.target.value)}>
        {DECISIONS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input aria-label={`Message à l’auteur pour ${s.number}`} placeholder="Message à l’auteur (facultatif)" className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button onClick={go}>Enregistrer la décision</Button>
    </div>
  )
}

export default function BoardPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const [b, setB] = useState<Board | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const load = useCallback(() => api<Board>(`/events/${eventId}/review-board`).then(setB, (e) => setError(errorText(e))), [eventId])
  useEffect(() => {
    void load()
  }, [load])
  if (error && !b) return <Alert tone="error">{error}</Alert>
  if (!b) return <Spinner />
  const p = b.progress
  return (
    <>
      <PageTitle
        title="Tableau de bord du président"
        subtitle={`${b.event.title} — ${b.event.reviewersPerSubmission} évaluateurs par soumission, évaluations avant le ${date(b.event.reviewDeadline, true)}`}
        actions={
          <>
            {p.understaffed > 0 && (
              <Button
                variant="secondary"
                onClick={async () => {
                  const r = await api<{ assigned: number }>(`/events/${eventId}/assign`, { method: 'POST' })
                  setNotice(`${r.assigned} affectation(s) ajoutée(s).`)
                  void load()
                }}
              >
                <Shuffle className="size-4" aria-hidden /> Compléter les affectations
              </Button>
            )}
            <Button
              disabled={p.late === 0}
              onClick={async () => {
                const r = await api<{ reminded: number }>(`/events/${eventId}/remind-late`, { method: 'POST' })
                setNotice(r.reminded ? `${r.reminded} évaluateur(s) relancé(s) par e-mail et notification.` : 'Tous les retardataires ont déjà été relancés dans les dernières 24 h.')
                void load()
              }}
            >
              <BellRing className="size-4" aria-hidden /> Relancer les retardataires ({p.late})
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-4">
        {notice && <Alert tone="success">{notice}</Alert>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Soumissions" value={p.submissions} />
          <Stat label="Évaluations rendues" value={`${p.reviewsDone} / ${p.reviewsExpected}`} hint={p.reviewsExpected ? `${Math.round((p.reviewsDone / p.reviewsExpected) * 100)} %` : undefined} />
          <Stat label="En retard" value={p.late} />
          <Stat label="Décisions" value={`${p.decided} / ${p.submissions}`} hint={`acceptées : ${p.accepted} · révisions : ${p.minorRevision} · refusées : ${p.rejected}`} />
        </div>
        {p.reviewsExpected > 0 && (
          <div className="h-3 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={p.reviewsDone} aria-valuemin={0} aria-valuemax={p.reviewsExpected} aria-label="Avancement des évaluations">
            <div className="h-full bg-emerald-600" style={{ width: `${(p.reviewsDone / p.reviewsExpected) * 100}%` }} />
          </div>
        )}
        {b.lateReviews.length > 0 && (
          <Alert tone="error">
            Évaluations en retard : {b.lateReviews.map((l) => `${l.submission} (${l.evaluator})`).join(', ')}
          </Alert>
        )}
        <Card title="Soumissions">
          <ul className="divide-y divide-line">
            {b.submissions.map((s) => {
              const decided = ['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(s.status!)
              const open = openId === s.id
              return (
                <li key={s.id} className="py-3">
                  <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpenId(open ? null : s.id)}>
                    <span className="min-w-0">
                      <span className="font-mono text-xs font-semibold text-brand-700">{s.number}</span>
                      <span className="block font-medium">{s.title}</span>
                      <span className="block text-xs text-muted">
                        {s.theme} · {s.reviews!.filter((r) => r.status === 'DONE').length}/{s.reviews!.length} évaluations
                        {s.reviews!.some((r) => r.late) && ' · retard'}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {s.average !== null && <span className="font-bold">{s.average!.toFixed(2)} / 20</span>}
                      <Badge tone={SUB_STATUS[s.status!].tone}>{SUB_STATUS[s.status!].label}</Badge>
                      <ChevronDown className={`size-4 transition ${open ? 'rotate-180' : ''}`} aria-hidden />
                    </span>
                  </button>
                  {open && (
                    <div className="mt-3 grid gap-3">
                      <p className="text-sm text-muted">
                        Auteurs : {s.authors!.map((a) => `${a.fullName} (${a.affiliation})`).join(' ; ')}
                      </p>
                      {s.reviews!.map((r) => (
                        <ReviewCard key={r.label} r={r} showIdentity />
                      ))}
                      {!decided && s.reviews!.some((r) => r.status === 'DONE') && <Decide s={s} onDone={() => void load()} />}
                      {decided && s.decisionNote && <p className="text-sm">Message à l’auteur : {s.decisionNote}</p>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </>
  )
}
