'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { BellRing, ClipboardCheck, Download, Gavel, Loader2, Sparkles, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { PaperStatusBadge, ToneBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { apiFetch, downloadFile, errorMessage } from '@/lib/api'
import { formatDate, recommendationLabels } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Paper, Recommendation } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Eligibility {
  userId: string
  name: string
  institution: string
  load: number
  eligible: boolean
  reason: string | null
}

export function ReviewerAssignments() {
  const { papers, user } = useApp()
  const isPresident = user?.role === 'president_comite' || user?.role === 'organisateur'
  // Évaluateur : la liste est restreinte par le serveur à ses affectations (vue anonymisée).
  const list = isPresident ? papers.filter((p) => p.reviews.length > 0) : papers
  const due = list.map((p) => p.assignment?.dueAt).filter(Boolean).sort()[0]
  return (
    <>
      <PageHeader
        title={isPresident ? 'Évaluations reçues' : 'Articles assignés'}
        description={
          isPresident
            ? 'Rapports déposés par les évaluateurs du comité scientifique.'
            : `Articles anonymisés à évaluer.${due ? ` Date limite de remise : ${formatDate(due)}.` : ''}`
        }
      />
      {list.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Aucun article" description="Aucun article ne vous est assigné pour le moment." />
      ) : (
        <div className="rounded-xl border bg-card shadow-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Référence</TableHead>
                <TableHead className="min-w-72">Titre (anonymisé)</TableHead>
                <TableHead className="hidden md:table-cell">Thématique</TableHead>
                <TableHead>État</TableHead>
                <TableHead className="pr-4 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((p) => {
                const mine = p.reviews[0]
                return (
                  <TableRow key={p.id}>
                    <TableCell className="pl-4 font-mono text-xs">{p.code}</TableCell>
                    <TableCell className="whitespace-normal"><span className="line-clamp-2 font-medium">{p.title}</span></TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{p.track}</TableCell>
                    <TableCell>
                      {isPresident ? (
                        <span className="text-sm">{p.reviews.length} / {p.assignedReviewers.length} rapport(s)</span>
                      ) : mine ? (
                        <ToneBadge tone="success" label="Évalué" />
                      ) : (
                        <ToneBadge tone="pending" label="À évaluer" />
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      {isPresident ? (
                        <Link href="/espace/comite" className={cn(buttonVariants({ variant: 'outline' }), 'h-8 px-3')}>Voir au comité</Link>
                      ) : (
                        <Link href={`/espace/evaluations/${p.id}`} className={cn(buttonVariants({ variant: mine ? 'outline' : 'default' }), 'h-8 px-3')}>
                          {mine ? 'Modifier' : 'Évaluer'}
                        </Link>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}

function DecisionDialog({ paper, onClose }: { paper: Paper; onClose: () => void }) {
  const { setFinalDecision } = useApp()
  const [decision, setDecision] = useState<Recommendation | ''>('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const avg = paper.averageScore ?? 0
  const canDecide = paper.status === 'en_evaluation' || paper.status === 'revise'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Décision finale – {paper.code}</DialogTitle>
          <DialogDescription>{paper.title}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between rounded-lg bg-surface p-3 text-sm">
            <span className="text-muted-foreground">Note moyenne des évaluateurs</span>
            <span className="font-heading text-lg font-bold text-primary">{avg ? avg.toFixed(2) : '–'} / 20</span>
          </div>
          <div className="flex max-h-64 flex-col gap-3 overflow-y-auto">
            {paper.reviews.map((r) => (
              <div key={r.id} className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {r.reviewerCode}
                    {r.overallScore != null && <span className="ml-2 font-normal text-muted-foreground">{r.overallScore.toFixed(1)} / 20</span>}
                  </span>
                  <span className="text-xs font-semibold">{recommendationLabels[r.recommendation]}</span>
                </div>
                {r.generalAssessment && <p className="text-xs leading-relaxed">{r.generalAssessment}</p>}
                {r.commentsCommittee && <p className="text-xs leading-relaxed text-muted-foreground"><strong className="text-brand-red">Confidentiel :</strong> {r.commentsCommittee}</p>}
              </div>
            ))}
          </div>
          {paper.decisions && paper.decisions.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Décision précédente : {recommendationLabels[paper.decisions[0].decision]} (v{paper.decisions[0].version}, {paper.decisions[0].by})
            </p>
          )}
          {canDecide ? (
            <>
              <SimpleSelect
                value={decision}
                onChange={(v) => setDecision(v as Recommendation)}
                ariaLabel="Décision"
                placeholder="Choisir la décision…"
                options={(Object.keys(recommendationLabels) as Recommendation[]).map((r) => ({ value: r, label: recommendationLabels[r] }))}
              />
              <div className="flex flex-col gap-2">
                <Label htmlFor="decision-comment">Message du comité aux auteurs (facultatif)</Label>
                <Textarea id="decision-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {paper.status === 'accepte_reserve' ? 'En attente de la version révisée de l’auteur.' : 'Décision déjà publiée.'}
            </p>
          )}
        </div>
        <DialogFooter>
          {paper.finalDecision && (
            <Button
              variant="ghost"
              onClick={() => downloadFile(`/submissions/${paper.id}/report`, `rapport-${paper.code}.pdf`).catch((err) => toast.error(errorMessage(err)))}
            >
              <Download aria-hidden />
              Rapport anonymisé
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>{canDecide ? 'Annuler' : 'Fermer'}</Button>
          {canDecide && (
            <Button
              disabled={!decision || busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await setFinalDecision(paper.id, decision as Recommendation, comment.trim())
                  toast.success('Décision publiée', { description: `${paper.code} : ${recommendationLabels[decision as Recommendation]} — l’auteur est notifié.` })
                  onClose()
                } catch (err) {
                  toast.error('Décision refusée', { description: errorMessage(err) })
                  setBusy(false)
                }
              }}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              Publier la décision
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CommitteeBoard() {
  const { papers, events, assignReviewer, autoAssign, refreshPapers } = useApp()
  const [deciding, setDeciding] = useState<Paper | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})
  const [eligible, setEligible] = useState<Record<string, Eligibility[]>>({})
  const [autoBusy, setAutoBusy] = useState(false)
  const [remindBusy, setRemindBusy] = useState(false)
  const eventIds = useMemo(() => [...new Set(papers.map((p) => p.eventId))], [papers])
  const [chosen, setChosen] = useState('')
  const eventId = chosen && eventIds.includes(chosen) ? chosen : eventIds[0] ?? ''
  const event = events.find((e) => e.id === eventId)
  const eventTitle = event?.title ?? papers.find((p) => p.eventId === eventId)?.eventTitle ?? ''
  const list = papers.filter((p) => p.eventId === eventId)
  const pending = list.filter((p) => p.status === 'soumis').length

  async function loadEligible(paperId: string) {
    if (eligible[paperId]) return
    try {
      const rows = await apiFetch<Eligibility[]>(`/submissions/${paperId}/eligible-evaluators`)
      setEligible((s) => ({ ...s, [paperId]: rows }))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function runAuto() {
    setAutoBusy(true)
    try {
      const res = await autoAssign(eventId)
      if (res.warnings.length) toast.warning(`${res.created} affectation(s) créée(s)`, { description: res.warnings.map((w) => w.message).join(' ') })
      else toast.success(`${res.created} affectation(s) créée(s)`, { description: 'Conflits d’intérêts exclus et charge équilibrée.' })
      setEligible({})
    } catch (err) {
      toast.error('Affectation impossible', { description: errorMessage(err) })
    } finally {
      setAutoBusy(false)
    }
  }

  /** CO-06 : relance des évaluateurs en retard (serveur : président ou organisateur, une fois par 24 h). */
  async function remindLate() {
    setRemindBusy(true)
    try {
      const r = await apiFetch<{ late: number; reminded: number; skipped: number }>(`/dashboard/committee/${eventId}/remind`, { method: 'POST' })
      if (r.reminded) toast.success(`${r.reminded} évaluateur(s) relancé(s)`, { description: 'Notification et e-mail envoyés.' })
      else if (r.late) toast.info('Déjà relancés au cours des dernières 24 h.')
      else toast.info('Aucune évaluation en retard.')
    } catch (err) {
      toast.error('Relance impossible', { description: errorMessage(err) })
    } finally {
      setRemindBusy(false)
    }
  }

  async function removeAssignment(paper: Paper, assignmentId: string, label: string) {
    try {
      await apiFetch(`/submissions/${paper.id}/assignments/${assignmentId}`, { method: 'DELETE' })
      toast.success(`${label} retiré de ${paper.code}`)
      setEligible((s) => ({ ...s, [paper.id]: undefined as never }))
      await refreshPapers()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader
        title={eventTitle ? `Communications – ${eventTitle}` : 'Communications'}
        description="Affectez les évaluateurs, consultez les rapports et publiez les décisions finales."
        actions={
          <>
            {eventIds.length > 1 && (
              <SimpleSelect
                value={eventId}
                onChange={setChosen}
                ariaLabel="Manifestation"
                className="w-72"
                options={eventIds.map((id) => ({ value: id, label: events.find((e) => e.id === id)?.title ?? papers.find((p) => p.eventId === id)?.eventTitle ?? id }))}
              />
            )}
            {eventId && (
              <Button variant="outline" className="h-10 px-4" disabled={remindBusy} onClick={remindLate}>
                {remindBusy ? <Loader2 className="animate-spin" aria-hidden /> : <BellRing aria-hidden />}
                Relancer les retardataires
              </Button>
            )}
            {eventId && (
              <Button className="h-10 px-4" disabled={autoBusy} onClick={runAuto}>
                {autoBusy ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
                Affectation automatique{pending ? ` (${pending})` : ''}
              </Button>
            )}
          </>
        }
      />
      {list.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Aucune communication" description="Les soumissions des manifestations dont vous présidez le comité apparaîtront ici." />
      ) : (
      <div className="rounded-xl border bg-card shadow-xs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Réf.</TableHead>
              <TableHead className="min-w-72">Communication</TableHead>
              <TableHead>Évaluateurs</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead className="pr-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="pl-4 font-mono text-xs">{p.code}</TableCell>
                <TableCell className="whitespace-normal">
                  <span className="line-clamp-1 font-medium">{p.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.track} · reçu le {formatDate(p.submittedAt)}
                    {p.averageScore != null && ` · moyenne ${p.averageScore.toFixed(1)}/20`}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-1">
                      {p.assignmentsDetail?.length ? p.assignmentsDetail.filter((a) => a.status !== 'DECLINED').map((a) => (
                        <span
                          key={a.id}
                          title={`${a.label} · ${a.evaluatorInstitution}${a.method === 'AUTO' ? ' · affectation automatique' : ' · affectation manuelle'}`}
                          className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]', p.reviews.some((x) => x.reviewerCode === a.label) ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}
                        >
                          {a.evaluatorName}
                          {!p.reviews.some((x) => x.reviewerCode === a.label) && !p.finalDecision && (
                            <button type="button" aria-label={`Retirer ${a.evaluatorName}`} onClick={() => removeAssignment(p, a.id, a.evaluatorName)} className="rounded hover:text-destructive">
                              <X className="size-3" />
                            </button>
                          )}
                        </span>
                      )) : <span className="text-xs text-brand-red">Aucun</span>}
                    </div>
                    {!p.finalDecision && (
                      <div className="flex items-center gap-1" onPointerEnter={() => loadEligible(p.id)} onFocus={() => loadEligible(p.id)}>
                        <SimpleSelect
                          value={pick[p.id] ?? ''}
                          onChange={(v) => setPick((s) => ({ ...s, [p.id]: v }))}
                          ariaLabel={`Évaluateur pour ${p.code}`}
                          placeholder="Évaluateur…"
                          className="h-8 w-44"
                          options={(eligible[p.id] ?? [])
                            .filter((r) => r.eligible)
                            .map((r) => ({ value: r.userId, label: `${r.name} (${r.load})` }))}
                        />
                        <Button
                          size="icon"
                          variant="outline"
                          disabled={!pick[p.id]}
                          aria-label="Affecter"
                          onClick={async () => {
                            const who = eligible[p.id]?.find((r) => r.userId === pick[p.id])?.name ?? 'Évaluateur'
                            try {
                              await assignReviewer(p.id, pick[p.id])
                              toast.success(`${who} affecté(e) à ${p.code}`)
                              setPick((s) => ({ ...s, [p.id]: '' }))
                              setEligible((s) => ({ ...s, [p.id]: undefined as never }))
                            } catch (err) {
                              toast.error('Affectation refusée', { description: errorMessage(err) })
                            }
                          }}
                        >
                          <UserPlus />
                        </Button>
                      </div>
                    )}
                    {eligible[p.id]?.some((r) => !r.eligible && r.reason && r.reason !== 'déjà assigné') && (
                      <p className="text-[11px] text-muted-foreground">
                        Exclus : {eligible[p.id].filter((r) => !r.eligible && r.reason && r.reason !== 'déjà assigné').map((r) => `${r.name} (${r.reason})`).join(', ')}
                      </p>
                    )}
                  </div>
                </TableCell>
                <TableCell><PaperStatusBadge status={p.status} /></TableCell>
                <TableCell className="pr-4 text-right">
                  <Button variant={p.finalDecision && p.status !== 'revise' ? 'outline' : 'default'} className="h-8 px-3" disabled={p.reviews.length === 0 && !p.finalDecision} onClick={() => setDeciding(p)}>
                    <Gavel aria-hidden />
                    {p.finalDecision && p.status !== 'revise' ? 'Revoir' : 'Décider'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      )}
      {deciding && <DecisionDialog paper={deciding} onClose={() => setDeciding(null)} />}
    </>
  )
}
