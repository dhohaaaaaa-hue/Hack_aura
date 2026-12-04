'use client'

import Link from 'next/link'
import { useMemo, useRef, useState } from 'react'
import { Check, Download, FilePlus2, FileText, Loader2, Search, Upload, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { apiFetch, downloadFile, downloadSigned, errorMessage } from '@/lib/api'
import { useApi } from '@/lib/use-api'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { PaperStatusBadge, ToneBadge } from '@/components/shared/status-badge'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate, recommendationLabels } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Paper } from '@/lib/types'
import { cn } from '@/lib/utils'

export function AuthorSubmissions() {
  const { papers, events, loading } = useApp()
  const [q, setQ] = useState('')
  // La liste est déjà filtrée par le serveur (soumissions dont je suis déposant ou co-auteur).
  const mine = useMemo(() => papers.filter((p) => !q || `${p.title} ${p.code}`.toLowerCase().includes(q.toLowerCase())), [papers, q])
  return (
    <>
      <PageHeader
        title="Mes soumissions"
        description="Suivez l’état d’évaluation de vos communications scientifiques."
        actions={<Link href="/espace/soumissions/nouvelle" className={cn(buttonVariants(), 'h-10 px-4')}><FilePlus2 aria-hidden />Nouvelle soumission</Link>}
      />
      <div className="rounded-xl border bg-card shadow-xs">
        <div className="border-b p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher par titre ou référence…" className="h-10 pl-9" aria-label="Rechercher" />
          </div>
        </div>
        {loading && papers.length === 0 ? (
          <div className="flex flex-col gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : mine.length === 0 ? (
          <div className="p-6"><EmptyState icon={FileText} title="Aucune soumission" description="Vous n’avez pas encore soumis de communication." /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Référence</TableHead>
                <TableHead className="min-w-72">Communication</TableHead>
                <TableHead className="hidden md:table-cell">Soumise le</TableHead>
                <TableHead className="pr-4">Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mine.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-4 font-mono text-xs">{p.code}</TableCell>
                  <TableCell className="whitespace-normal">
                    <Link href={`/espace/soumissions/${p.id}`} className="flex flex-col hover:text-primary">
                      <span className="line-clamp-1 font-medium">{p.title}</span>
                      <span className="line-clamp-1 text-xs text-muted-foreground">{p.eventTitle ?? events.find((e) => e.id === p.eventId)?.title}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{formatDate(p.submittedAt)}</TableCell>
                  <TableCell className="pr-4"><PaperStatusBadge status={p.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  )
}

function trackingSteps(p: Paper) {
  const decided = !!p.finalDecision
  return [
    { label: 'Soumission reçue', done: true, date: formatDate(p.submittedAt) },
    { label: 'Évaluateurs affectés', done: p.assignedReviewers.length > 0 || decided, date: p.assignedReviewers.length ? `${p.assignedReviewers.length} évaluateur(s)` : 'En attente' },
    { label: 'Évaluation en cours', done: (p.reviewsCompleted ?? p.reviews.length) > 0 || decided, date: `${p.reviewsCompleted ?? p.reviews.length} rapport(s) reçu(s)` },
    { label: 'Décision finale', done: decided, date: decided ? recommendationLabels[p.finalDecision!] : 'Non communiquée' },
  ]
}

export function SubmissionDetail({ id }: { id: string }) {
  const { papers, events, refreshPapers } = useApp()
  const { data: p, loading, error, reload } = useApi<Paper>(`/submissions/${id}`, { deps: [papers] })
  if (loading && !p) return <Skeleton className="h-96 w-full" />
  if (!p) return <EmptyState icon={FileText} title="Soumission introuvable" description={error ?? 'Vérifiez la référence de votre communication.'} />
  const event = events.find((e) => e.id === p.eventId)
  const steps = trackingSteps(p)
  const dl = (path: string, name: string) => downloadFile(path, name).catch((err) => toast.error('Téléchargement impossible', { description: errorMessage(err) }))
  const dlSigned = (path: string, name: string) => downloadSigned(path, name).catch((err) => toast.error('Téléchargement impossible', { description: errorMessage(err) }))

  async function withdraw() {
    try {
      await apiFetch(`/submissions/${id}/withdraw`, { method: 'POST' })
      toast.success('Soumission retirée')
      await Promise.all([reload(), refreshPapers()])
    } catch (err) {
      toast.error('Retrait impossible', { description: errorMessage(err) })
    }
  }

  return (
    <>
      <PageHeader
        title={p.title}
        description={`${p.code} · ${p.eventTitle ?? event?.title ?? ''}${p.version && p.version > 1 ? ` · version ${p.version}` : ''}`}
        actions={
          <>
            <Button variant="outline" className="h-10 px-4" onClick={() => dlSigned(`/submissions/${p.id}/file-url`, p.fileName || `${p.code}.pdf`)}>
              <Download aria-hidden />
              Manuscrit
            </Button>
            {(p.status === 'soumis' || p.status === 'en_evaluation') && (
              <Button variant="ghost" className="h-10 px-4 text-muted-foreground" onClick={withdraw}>
                <Undo2 aria-hidden />
                Retirer
              </Button>
            )}
            <PaperStatusBadge status={p.status} />
          </>
        }
      />
      <SectionCard title="Suivi de l’évaluation">
        <ol className="grid gap-4 md:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-start gap-3">
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold', s.done ? 'bg-primary text-primary-foreground' : 'border-2 bg-background text-muted-foreground')}>
                {s.done ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              <div>
                <p className="text-sm font-semibold">{s.label}</p>
                <p className="text-xs text-muted-foreground">{s.date}</p>
              </div>
            </li>
          ))}
        </ol>
      </SectionCard>
      {p.finalDecision && (
        <div className={cn('rounded-xl border p-5', p.finalDecision === 'refuse' ? 'border-brand-red/30 bg-brand-red/5' : 'border-primary/30 bg-primary/5')}>
          <p className="text-xs font-semibold text-muted-foreground">Décision du comité scientifique</p>
          <p className={cn('font-heading text-xl font-bold', p.finalDecision === 'refuse' ? 'text-brand-red' : 'text-primary')}>{recommendationLabels[p.finalDecision]}</p>
          {p.decisionComment && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.decisionComment}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => dl(`/submissions/${p.id}/report`, `rapport-evaluation-${p.code}.pdf`)} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              <Download className="size-4" aria-hidden />
              Rapport d’évaluation anonymisé (PDF)
            </button>
            {p.finalDecision !== 'refuse' && (
              <Link href={`/manifestations/${event?.slug ?? p.eventId}/inscription?category=communicant`} className="text-sm font-medium text-primary hover:underline">
                Procéder à l’inscription en tant que communicant →
              </Link>
            )}
          </div>
        </div>
      )}
      {p.status === 'accepte_reserve' && <UploadVersion paperId={p.id} kind="revision" onDone={reload} />}
      {p.status === 'accepte' && !p.files?.some((f) => f.isFinal) && <UploadVersion paperId={p.id} kind="final" onDone={reload} />}
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard title="Résumé">
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{p.abstract}</p>
            <div className="flex flex-wrap gap-2">{p.keywords.map((k) => <span key={k} className="rounded-full border bg-surface px-2.5 py-1 text-xs">{k}</span>)}</div>
            <p className="text-xs text-muted-foreground">Fichier : <span className="font-medium text-foreground">{p.fileName}</span> · Thématique : {p.track}</p>
            {p.files && p.files.length > 1 && (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {p.files.map((f) => (
                  <li key={f.version}>Version {f.version}{f.isFinal ? ' (définitive)' : ''} · {f.name} · {f.uploadedAt ? formatDate(f.uploadedAt) : ''}</li>
                ))}
              </ul>
            )}
          </div>
        </SectionCard>
        <SectionCard title="Auteurs">
          <ul className="flex flex-col gap-3">
            {p.authors.map((a) => (
              <li key={`${a.email}-${a.name}`} className="flex flex-col text-sm">
                <span className="font-medium">{a.name}</span>
                <span className="text-xs text-muted-foreground">{a.affiliation} · {a.email}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
      <SectionCard title="Commentaires des évaluateurs" description="Les évaluateurs restent anonymes.">
        {p.reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun rapport communiqué pour l’instant.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {p.reviews.map((r, i) => (
              <li key={r.id} className="flex flex-col gap-2 rounded-lg bg-surface p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">
                    {r.reviewerCode || `Évaluateur ${String.fromCharCode(65 + i)}`}
                    {r.overallScore != null && <span className="ml-2 font-normal text-muted-foreground">· {r.overallScore.toFixed(1)} / 20</span>}
                  </span>
                  <ToneBadge tone={r.recommendation === 'refuse' ? 'danger' : r.recommendation === 'accepte' ? 'success' : 'progress'} label={recommendationLabels[r.recommendation]} />
                </div>
                {r.generalAssessment && <p className="text-sm leading-relaxed">{r.generalAssessment}</p>}
                <p className="text-sm leading-relaxed text-muted-foreground">{r.commentsAuthors}</p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  )
}

function UploadVersion({ paperId, kind, onDone }: { paperId: string; kind: 'revision' | 'final'; onDone: () => void }) {
  const { refreshPapers } = useApp()
  const [file, setFile] = useState<File | null>(null)
  const [letter, setLetter] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function send() {
    if (!file) return toast.error('Sélectionnez le fichier PDF.')
    if (kind === 'revision' && letter.trim().length < 20) return toast.error('La lettre de réponse aux évaluateurs doit contenir au moins 20 caractères.')
    const data = new FormData()
    data.append('file', file)
    if (kind === 'revision') data.append('responseLetter', letter.trim())
    setBusy(true)
    try {
      await apiFetch(`/submissions/${paperId}/${kind === 'revision' ? 'revision' : 'final-version'}`, { body: data })
      toast.success(kind === 'revision' ? 'Version révisée transmise au comité' : 'Version définitive déposée')
      setFile(null)
      setLetter('')
      onDone()
      await refreshPapers()
    } catch (err) {
      toast.error('Dépôt refusé', { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard
      title={kind === 'revision' ? 'Déposer la version révisée' : 'Déposer la version définitive'}
      description={kind === 'revision' ? 'Corrigez le manuscrit selon les commentaires, puis répondez point par point aux évaluateurs.' : 'Version camera-ready destinée aux actes de la manifestation.'}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept="application/pdf" className="sr-only" id={`upload-${kind}`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <Button variant="outline" className="h-10 px-4" onClick={() => input.current?.click()}>
            <Upload aria-hidden />
            {file ? 'Changer de fichier' : 'Choisir le PDF'}
          </Button>
          {file && <span className="text-sm text-muted-foreground">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} Mo</span>}
        </div>
        {kind === 'revision' && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="response-letter">Réponse aux évaluateurs</Label>
            <Textarea id="response-letter" rows={4} value={letter} onChange={(e) => setLetter(e.target.value)} />
          </div>
        )}
        <div>
          <Button className="h-10 px-4" disabled={busy} onClick={send}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Envoyer
          </Button>
        </div>
      </div>
    </SectionCard>
  )
}
