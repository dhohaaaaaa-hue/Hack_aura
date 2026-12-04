'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ClipboardCheck, Gavel, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { PaperStatusBadge, ToneBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, recommendationLabels } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Paper, Recommendation } from '@/lib/types'
import { cn } from '@/lib/utils'

const reviewerPool = ['REV-03', 'REV-07', 'REV-09', 'REV-12', 'REV-15']

export function ReviewerAssignments() {
  const { papers, user } = useApp()
  const isPresident = user?.role === 'president_comite'
  const list = isPresident ? papers.filter((p) => p.reviews.length > 0) : papers.filter((p) => p.assignedReviewers.includes('REV-07'))
  return (
    <>
      <PageHeader
        title={isPresident ? 'Évaluations reçues' : 'Articles assignés'}
        description={isPresident ? 'Rapports déposés par les évaluateurs du comité scientifique.' : 'Articles anonymisés à évaluer. Date limite de remise : 20 décembre 2026.'}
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
                const mine = p.reviews.find((r) => r.reviewerCode === 'REV-07')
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
  const avg = paper.reviews.length
    ? paper.reviews.reduce((s, r) => s + Object.values(r.scores).reduce((a, b) => a + b, 0) / 4, 0) / paper.reviews.length
    : 0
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
            <span className="font-heading text-lg font-bold text-primary">{avg ? avg.toFixed(2) : '–'} / 5</span>
          </div>
          {paper.reviews.map((r) => (
            <div key={r.id} className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs">{r.reviewerCode}</span>
                <span className="text-xs font-semibold">{recommendationLabels[r.recommendation]}</span>
              </div>
              {r.commentsCommittee && <p className="text-xs leading-relaxed text-muted-foreground"><strong className="text-brand-red">Confidentiel :</strong> {r.commentsCommittee}</p>}
            </div>
          ))}
          <SimpleSelect
            value={decision}
            onChange={(v) => setDecision(v as Recommendation)}
            ariaLabel="Décision"
            placeholder="Choisir la décision…"
            options={(Object.keys(recommendationLabels) as Recommendation[]).map((r) => ({ value: r, label: recommendationLabels[r] }))}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button
            disabled={!decision}
            onClick={() => {
              setFinalDecision(paper.id, decision as Recommendation)
              toast.success('Décision publiée', { description: `${paper.code} : ${recommendationLabels[decision as Recommendation]}` })
              onClose()
            }}
          >
            Publier la décision
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CommitteeBoard() {
  const { papers, assignReviewer } = useApp()
  const [deciding, setDeciding] = useState<Paper | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})
  const list = papers.filter((p) => p.eventId === 'evt-001')

  return (
    <>
      <PageHeader title="Communications – CIIA 2027" description="Affectez les évaluateurs, consultez les rapports et publiez les décisions finales." />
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
                  <span className="text-xs text-muted-foreground">{p.track} · reçu le {formatDate(p.submittedAt)}</span>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-1">
                      {p.assignedReviewers.length ? p.assignedReviewers.map((r) => (
                        <span key={r} className={cn('rounded px-1.5 py-0.5 font-mono text-[11px]', p.reviews.some((x) => x.reviewerCode === r) ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>{r}</span>
                      )) : <span className="text-xs text-brand-red">Aucun</span>}
                    </div>
                    {!p.finalDecision && (
                      <div className="flex items-center gap-1">
                        <SimpleSelect
                          value={pick[p.id] ?? ''}
                          onChange={(v) => setPick((s) => ({ ...s, [p.id]: v }))}
                          ariaLabel={`Évaluateur pour ${p.code}`}
                          placeholder="Évaluateur…"
                          className="h-8 w-32"
                          options={reviewerPool.filter((r) => !p.assignedReviewers.includes(r)).map((r) => ({ value: r, label: r }))}
                        />
                        <Button
                          size="icon"
                          variant="outline"
                          disabled={!pick[p.id]}
                          aria-label="Affecter"
                          onClick={() => {
                            assignReviewer(p.id, pick[p.id])
                            toast.success(`${pick[p.id]} affecté à ${p.code}`)
                            setPick((s) => ({ ...s, [p.id]: '' }))
                          }}
                        >
                          <UserPlus />
                        </Button>
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell><PaperStatusBadge status={p.status} /></TableCell>
                <TableCell className="pr-4 text-right">
                  <Button variant={p.finalDecision ? 'outline' : 'default'} className="h-8 px-3" disabled={p.reviews.length === 0 && !p.finalDecision} onClick={() => setDeciding(p)}>
                    <Gavel aria-hidden />
                    {p.finalDecision ? 'Revoir' : 'Décider'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {deciding && <DecisionDialog paper={deciding} onClose={() => setDeciding(null)} />}
    </>
  )
}
