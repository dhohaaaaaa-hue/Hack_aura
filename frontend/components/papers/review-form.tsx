'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { EyeOff, FileText, Loader2, Lock, Send } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadSigned, errorMessage } from '@/lib/api'
import { useApi } from '@/lib/use-api'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { recommendationLabels } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { EvaluationCriterion, Paper, Recommendation } from '@/lib/types'
import { cn } from '@/lib/utils'

const help: Record<string, string> = {
  pertinence: 'Adéquation avec les thématiques et intérêt du sujet',
  originalite: 'Caractère novateur de la contribution',
  methodologie: 'Rigueur de l’approche et validité des résultats',
  presentation: 'Clarté, structure, qualité de la rédaction',
}

const defaultCriteria: EvaluationCriterion[] = [
  { key: 'pertinence', label: 'Pertinence scientifique', weight: 30, maxScore: 5 },
  { key: 'originalite', label: 'Originalité', weight: 25, maxScore: 5 },
  { key: 'methodologie', label: 'Méthodologie', weight: 30, maxScore: 5 },
  { key: 'presentation', label: 'Qualité de la présentation', weight: 15, maxScore: 5 },
]

const scaleLabels = ['Insuffisant', 'Faible', 'Moyen', 'Bon', 'Excellent']

function ScoreScale({ id, value, max, onChange }: { id: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <div role="radiogroup" aria-labelledby={id} className={cn('grid gap-1.5', max <= 5 ? 'grid-cols-5' : 'grid-cols-5 sm:grid-cols-10')}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={max === 5 ? `${n} – ${scaleLabels[n - 1]}` : `${n} sur ${max}`}
          onClick={() => onChange(n)}
          className={cn(
            'flex h-11 flex-col items-center justify-center rounded-lg border text-sm font-semibold transition-colors',
            value >= n && value > 0 ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted',
          )}
        >
          {n}
        </button>
      ))}
    </div>
  )
}

export function ReviewForm({ id }: { id: string }) {
  const { data: paper, loading, error } = useApi<Paper>(`/submissions/${id}`)
  if (loading && !paper) return <Skeleton className="h-96 w-full" />
  if (!paper) return <EmptyState icon={FileText} title="Article introuvable" description={error ?? 'Cet article ne vous est pas assigné.'} />
  return <ReviewFormInner key={paper.id} paper={paper} />
}

function ReviewFormInner({ paper }: { paper: Paper }) {
  const router = useRouter()
  const { events, submitReview } = useApp()
  const event = events.find((e) => e.id === paper.eventId)
  const criteria = event?.criteria?.length ? event.criteria : defaultCriteria
  const existing = paper.reviews[0]
  const [scores, setScores] = useState<Record<string, number>>(() => Object.fromEntries(criteria.map((c) => [c.key, existing?.scores?.[c.key] ?? 0])))
  const [generalAssessment, setGA] = useState(existing?.generalAssessment ?? '')
  const [commentsAuthors, setCA] = useState(existing?.commentsAuthors ?? '')
  const [commentsCommittee, setCC] = useState(existing?.commentsCommittee ?? '')
  const [recommendation, setRec] = useState<Recommendation | ''>(existing?.recommendation ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const closed = !!paper.finalDecision && paper.status !== 'revise'

  const complete = criteria.every((c) => (scores[c.key] ?? 0) > 0)
  const totalWeight = criteria.reduce((s, c) => s + c.weight, 0) || 1
  // Aperçu : la note officielle (sur 20) est recalculée par le serveur à partir des mêmes poids.
  const weighted = complete ? (criteria.reduce((s, c) => s + (c.weight * (scores[c.key] ?? 0)) / c.maxScore, 0) / totalWeight) * 20 : 0

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!complete) err.scores = 'Attribuez une note à chaque critère.'
    if (generalAssessment.trim().length < 20) err.ga = 'Appréciation générale : 20 caractères minimum.'
    if (commentsAuthors.trim().length < 30) err.ca = 'Rédigez des commentaires constructifs (30 caractères minimum).'
    if (!recommendation) err.rec = 'Sélectionnez une recommandation finale.'
    setErrors(err)
    if (Object.keys(err).length) return toast.error('Rapport incomplet.')
    setBusy(true)
    try {
      await submitReview(paper.id, {
        scores,
        generalAssessment: generalAssessment.trim(),
        commentsAuthors: commentsAuthors.trim(),
        commentsCommittee: commentsCommittee.trim(),
        recommendation: recommendation as Recommendation,
      })
      toast.success('Rapport d’évaluation envoyé', { description: `Article ${paper.code}` })
      router.push('/espace/evaluations')
    } catch (err) {
      toast.error('Envoi refusé', { description: errorMessage(err) })
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={`Évaluation de l’article ${paper.code}`} description={`${paper.eventTitle ?? event?.title ?? ''}${paper.assignment?.dueAt ? ` · à rendre avant le ${new Date(paper.assignment.dueAt).toLocaleDateString('fr-FR')}` : ''}`} />
      <p className="flex items-center gap-2 rounded-lg border border-navy/10 bg-navy/5 px-4 py-3 text-sm text-navy">
        <EyeOff className="size-4 shrink-0" aria-hidden />
        Évaluation en double aveugle : l’identité et l’affiliation des auteurs ne sont pas communiquées.
      </p>
      <form onSubmit={onSubmit} noValidate className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <SectionCard title={paper.title} description={`Thématique : ${paper.track}`}>
            <div className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed text-muted-foreground">{paper.abstract}</p>
              <div className="flex flex-wrap gap-2">{paper.keywords.map((k) => <span key={k} className="rounded-full border bg-surface px-2.5 py-1 text-xs">{k}</span>)}</div>
              <button
                type="button"
                onClick={() => downloadSigned(`/submissions/${paper.id}/file-url`, paper.fileName).catch((err) => toast.error(errorMessage(err)))}
                className="flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline"
              >
                <FileText className="size-4" aria-hidden />
                {paper.fileName}
              </button>
            </div>
          </SectionCard>

          <SectionCard title="Grille d’évaluation" description="Notez chaque critère (1 = insuffisant). La pondération de chaque critère est indiquée.">
            <div className="flex flex-col gap-6">
              {criteria.map((c) => (
                <div key={c.key} className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
                  <div className="md:w-64">
                    <p id={`crit-${c.key}`} className="text-sm font-semibold">{c.label} <span className="font-normal text-muted-foreground">· {c.weight} %</span></p>
                    <p className="text-xs text-muted-foreground">{help[c.key] ?? `Note de 1 à ${c.maxScore}`}</p>
                  </div>
                  <div className="flex-1"><ScoreScale id={`crit-${c.key}`} max={c.maxScore} value={scores[c.key] ?? 0} onChange={(v) => setScores((s) => ({ ...s, [c.key]: v }))} /></div>
                </div>
              ))}
              {errors.scores && <p className="text-xs text-destructive">{errors.scores}</p>}
            </div>
          </SectionCard>

          <SectionCard title="Commentaires">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="ga">Appréciation générale</Label>
                <Textarea id="ga" rows={3} value={generalAssessment} onChange={(e) => setGA(e.target.value)} aria-invalid={!!errors.ga} />
                {errors.ga && <p className="text-xs text-destructive">{errors.ga}</p>}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ca">Commentaires destinés aux auteurs</Label>
                <Textarea id="ca" rows={5} value={commentsAuthors} onChange={(e) => setCA(e.target.value)} aria-invalid={!!errors.ca} />
                {errors.ca && <p className="text-xs text-destructive">{errors.ca}</p>}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="cc" className="flex items-center gap-1.5"><Lock className="size-3.5 text-brand-red" aria-hidden />Commentaires confidentiels au comité scientifique</Label>
                <Textarea id="cc" rows={3} value={commentsCommittee} onChange={(e) => setCC(e.target.value)} />
                <p className="text-xs text-muted-foreground">Non transmis aux auteurs.</p>
              </div>
            </div>
          </SectionCard>
        </div>

        <aside className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
          <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
            <p className="text-sm font-semibold">Note globale pondérée</p>
            <div className="flex items-end gap-2">
              <span className="font-heading text-4xl font-bold text-primary tabular-nums">{weighted ? weighted.toFixed(1) : '–'}</span>
              <span className="pb-1 text-sm text-muted-foreground">/ 20</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(weighted / 20) * 100}%` }} />
            </div>
            <ul className="flex flex-col gap-1.5 text-xs">
              {criteria.map((c) => (
                <li key={c.key} className="flex justify-between"><span className="text-muted-foreground">{c.label}</span><span className="font-semibold tabular-nums">{scores[c.key] || '–'} / {c.maxScore}</span></li>
              ))}
            </ul>
          </div>
          <fieldset className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
            <legend className="sr-only">Recommandation finale</legend>
            <p className="text-sm font-semibold" aria-hidden>Recommandation finale</p>
            {(Object.keys(recommendationLabels) as Recommendation[]).map((r) => (
              <label key={r} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors', recommendation === r ? (r === 'refuse' ? 'border-brand-red bg-brand-red/5' : 'border-primary bg-primary/5') : 'hover:bg-muted')}>
                <input type="radio" name="rec" value={r} checked={recommendation === r} onChange={() => setRec(r)} className="size-4 accent-primary" />
                {recommendationLabels[r]}
              </label>
            ))}
            {errors.rec && <p className="text-xs text-destructive">{errors.rec}</p>}
            <Button type="submit" className="mt-2 h-10" disabled={busy || closed}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              {closed ? 'Évaluation close (décision rendue)' : existing ? 'Mettre à jour le rapport' : 'Envoyer le rapport'}
            </Button>
          </fieldset>
        </aside>
      </form>
    </>
  )
}
