'use client'

import { EyeOff, FileText } from 'lucide-react'
import { useParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { ReviewCard } from '@/components/review/review-cards'
import { Alert, Badge, Button, Card, Field, inputClass, PageTitle, Spinner } from '@/components/ui'
import { api, date, errorText } from '@/lib/api'
import { downloadSigned } from '@/lib/files'
import { DECISIONS, type SubmissionDto } from '@/lib/submissions'

export default function EvaluatePage() {
  const { id } = useParams<{ id: string }>()
  const [s, setS] = useState<SubmissionDto | null>(null)
  const [scores, setScores] = useState<Record<string, number>>({})
  const [recommendation, setRecommendation] = useState('')
  const [toAuthors, setToAuthors] = useState('')
  const [toCommittee, setToCommittee] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<SubmissionDto>(`/submissions/${id}`).then(setS, (e) => setError(errorText(e)))
  }, [id])
  // CO-05 : note globale calculée en direct (le serveur la recalcule).
  const total = useMemo(() => {
    if (!s) return null
    if (s.criteria.some((c) => scores[c.id] === undefined)) return null
    const w = s.criteria.reduce((a, c) => a + c.weight, 0)
    return (s.criteria.reduce((a, c) => a + (scores[c.id] / 5) * c.weight, 0) / w) * 20
  }, [s, scores])

  if (error && !s) return <Alert tone="error">{error}</Alert>
  if (!s) return <Spinner />
  if (s.relation !== 'evaluator') return <Alert tone="error">Cette soumission ne vous est pas assignée.</Alert>
  const a = s.assignment!

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (total === null) return setError('Notez tous les critères.')
    if (!recommendation) return setError('Choisissez une recommandation.')
    if (toAuthors.trim().length < 20) return setError('Le commentaire aux auteurs doit contenir au moins 20 caractères.')
    setBusy(true)
    try {
      setS(await api<SubmissionDto>(`/assignments/${a.id}/evaluation`, { body: { scores, recommendation, commentToAuthors: toAuthors, commentToCommittee: toCommittee } }))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle
        title={s.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-brand-700">{s.number}</span> · {s.theme} · vous êtes « {a.label} » · à rendre avant le {date(a.dueAt, true)}
            {a.late && <Badge tone="red">En retard</Badge>}
          </span>
        }
        actions={
          <Button variant="secondary" onClick={() => downloadSigned(`/submissions/${s.id}/file-url`, `${s.number}-anonyme.pdf`).catch((e) => setError(errorText(e)))}>
            <FileText className="size-4" aria-hidden /> Manuscrit anonymisé
          </Button>
        }
      />
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
          <EyeOff className="size-4 shrink-0" aria-hidden /> Double aveugle : les auteurs et leurs affiliations ne vous sont pas communiqués.
        </p>
        <Card title="Résumé">
          <p className="text-sm whitespace-pre-line">{s.abstract}</p>
          <p className="mt-2 text-sm text-muted">Mots-clés : {s.keywords.join(', ')}</p>
        </Card>
        {a.evaluation ? (
          <Card title="Votre évaluation (envoyée)">
            <ReviewCard r={a.evaluation} showIdentity />
          </Card>
        ) : (
          <form onSubmit={send}>
            <Card title="Grille d’évaluation" description="Chaque critère est noté de 0 (insuffisant) à 5 (excellent) ; la note globale sur 20 est pondérée.">
              <div className="flex flex-col gap-4">
                {error && <Alert tone="error">{error}</Alert>}
                {s.criteria.map((c) => (
                  <fieldset key={c.id} className="rounded-lg border border-line p-3">
                    <legend className="px-1 text-sm font-semibold">
                      {c.label} <span className="font-normal text-muted">— poids {c.weight} %</span>
                    </legend>
                    <div className="flex flex-wrap gap-2" role="radiogroup">
                      {[0, 1, 2, 3, 4, 5].map((v) => (
                        <label key={v} className={`flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${scores[c.id] === v ? 'border-brand-700 bg-brand-700 text-white' : 'border-line hover:bg-surface'}`}>
                          <input type="radio" name={c.id} value={v} className="sr-only" checked={scores[c.id] === v} onChange={() => setScores({ ...scores, [c.id]: v })} />
                          {v}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <p className="text-right text-lg" aria-live="polite">
                  Note globale : <strong>{total === null ? '—' : `${total.toFixed(2)} / 20`}</strong>
                </p>
                <Field label="Recommandation" htmlFor="reco">
                  <select id="reco" className={inputClass} value={recommendation} onChange={(e) => setRecommendation(e.target.value)}>
                    <option value="">— Choisir —</option>
                    {DECISIONS.map(([v]) => (
                      <option key={v} value={v}>
                        {v === 'ACCEPTED' ? 'Accepter' : v === 'REJECTED' ? 'Refuser' : 'Révision mineure'}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Commentaire aux auteurs (transmis de façon anonyme)" htmlFor="c-authors">
                  <textarea id="c-authors" rows={5} className={inputClass} value={toAuthors} onChange={(e) => setToAuthors(e.target.value)} />
                </Field>
                <Field label="Commentaire confidentiel au comité (jamais transmis aux auteurs)" htmlFor="c-committee">
                  <textarea id="c-committee" rows={3} className={inputClass} value={toCommittee} onChange={(e) => setToCommittee(e.target.value)} />
                </Field>
                <div className="flex justify-end">
                  <Button type="submit" disabled={busy}>
                    {busy ? 'Envoi…' : 'Envoyer l’évaluation'}
                  </Button>
                </div>
              </div>
            </Card>
          </form>
        )}
      </div>
    </>
  )
}
