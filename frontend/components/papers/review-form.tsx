'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { EyeOff, FileText, Lock, Send } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { recommendationLabels } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Recommendation, Review } from '@/lib/types'
import { cn } from '@/lib/utils'

const criteria: { key: keyof Review['scores']; label: string; help: string }[] = [
  { key: 'pertinence', label: 'Pertinence scientifique', help: 'Adéquation avec les thématiques et intérêt du sujet' },
  { key: 'originalite', label: 'Originalité', help: 'Caractère novateur de la contribution' },
  { key: 'methodologie', label: 'Méthodologie', help: 'Rigueur de l’approche et validité des résultats' },
  { key: 'presentation', label: 'Qualité de la présentation', help: 'Clarté, structure, qualité de la rédaction' },
]

const scaleLabels = ['Insuffisant', 'Faible', 'Moyen', 'Bon', 'Excellent']

function ScoreScale({ id, value, onChange }: { id: string; value: number; onChange: (v: number) => void }) {
  return (
    <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-5 gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} – ${scaleLabels[n - 1]}`}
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
  const router = useRouter()
  const { papers, events, submitReview } = useApp()
  const paper = papers.find((p) => p.id === id)
  const existing = paper?.reviews.find((r) => r.reviewerCode === 'REV-07')
  const [scores, setScores] = useState<Review['scores']>(existing?.scores ?? { pertinence: 0, originalite: 0, methodologie: 0, presentation: 0 })
  const [commentsAuthors, setCA] = useState(existing?.commentsAuthors ?? '')
  const [commentsCommittee, setCC] = useState(existing?.commentsCommittee ?? '')
  const [recommendation, setRec] = useState<Recommendation | ''>(existing?.recommendation ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  if (!paper) return <EmptyState icon={FileText} title="Article introuvable" description="Cet article ne vous est pas assigné." />

  const values = Object.values(scores)
  const avg = values.every((v) => v > 0) ? values.reduce((a, b) => a + b, 0) / values.length : 0
  const event = events.find((e) => e.id === paper.eventId)

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (values.some((v) => v === 0)) err.scores = 'Attribuez une note à chaque critère.'
    if (commentsAuthors.trim().length < 30) err.ca = 'Rédigez des commentaires constructifs (30 caractères minimum).'
    if (!recommendation) err.rec = 'Sélectionnez une recommandation finale.'
    setErrors(err)
    if (Object.keys(err).length) return toast.error('Rapport incomplet.')
    submitReview(paper!.id, { scores, commentsAuthors: commentsAuthors.trim(), commentsCommittee: commentsCommittee.trim(), recommendation: recommendation as Recommendation })
    toast.success('Rapport d’évaluation envoyé', { description: `Article ${paper!.code}` })
    router.push('/espace/evaluations')
  }

  return (
    <>
      <PageHeader title={`Évaluation de l’article ${paper.code}`} description={event?.title} />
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
              <button type="button" onClick={() => toast.info('Ouverture du manuscrit anonymisé (simulation)')} className="flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline">
                <FileText className="size-4" aria-hidden />
                {paper.code}_anonymise.pdf
              </button>
            </div>
          </SectionCard>

          <SectionCard title="Grille d’évaluation" description="Notez chaque critère de 1 (insuffisant) à 5 (excellent).">
            <div className="flex flex-col gap-6">
              {criteria.map((c) => (
                <div key={c.key} className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
                  <div className="md:w-64">
                    <p id={`crit-${c.key}`} className="text-sm font-semibold">{c.label}</p>
                    <p className="text-xs text-muted-foreground">{c.help}</p>
                  </div>
                  <div className="flex-1"><ScoreScale id={`crit-${c.key}`} value={scores[c.key]} onChange={(v) => setScores((s) => ({ ...s, [c.key]: v }))} /></div>
                </div>
              ))}
              {errors.scores && <p className="text-xs text-destructive">{errors.scores}</p>}
            </div>
          </SectionCard>

          <SectionCard title="Commentaires">
            <div className="flex flex-col gap-5">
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
            <p className="text-sm font-semibold">Note globale</p>
            <div className="flex items-end gap-2">
              <span className="font-heading text-4xl font-bold text-primary tabular-nums">{avg ? avg.toFixed(1) : '–'}</span>
              <span className="pb-1 text-sm text-muted-foreground">/ 5</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(avg / 5) * 100}%` }} />
            </div>
            <ul className="flex flex-col gap-1.5 text-xs">
              {criteria.map((c) => (
                <li key={c.key} className="flex justify-between"><span className="text-muted-foreground">{c.label}</span><span className="font-semibold tabular-nums">{scores[c.key] || '–'}</span></li>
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
            <Button type="submit" className="mt-2 h-10">
              <Send aria-hidden />
              {existing ? 'Mettre à jour le rapport' : 'Envoyer le rapport'}
            </Button>
          </fieldset>
        </aside>
      </form>
    </>
  )
}
