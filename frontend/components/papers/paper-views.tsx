'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Check, FilePlus2, FileText, Search } from 'lucide-react'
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
  const { papers, events, user } = useApp()
  const [q, setQ] = useState('')
  const mine = useMemo(
    () => papers.filter((p) => p.authors.some((a) => a.email === user?.email)).filter((p) => !q || `${p.title} ${p.code}`.toLowerCase().includes(q.toLowerCase())),
    [papers, user, q],
  )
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
        {mine.length === 0 ? (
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
                      <span className="line-clamp-1 text-xs text-muted-foreground">{events.find((e) => e.id === p.eventId)?.title}</span>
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
    { label: 'Évaluation en cours', done: p.reviews.length > 0 || decided, date: `${p.reviews.length} rapport(s) reçu(s)` },
    { label: 'Décision finale', done: decided, date: decided ? recommendationLabels[p.finalDecision!] : 'Non communiquée' },
  ]
}

export function SubmissionDetail({ id }: { id: string }) {
  const { papers, events } = useApp()
  const p = papers.find((x) => x.id === id)
  if (!p) return <EmptyState icon={FileText} title="Soumission introuvable" description="Vérifiez la référence de votre communication." />
  const event = events.find((e) => e.id === p.eventId)
  const steps = trackingSteps(p)

  return (
    <>
      <PageHeader title={p.title} description={`${p.code} · ${event?.title ?? ''}`} actions={<PaperStatusBadge status={p.status} />} />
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
          {p.finalDecision !== 'refuse' && (
            <Link href={`/manifestations/${p.eventId}/inscription`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Procéder à l’inscription en tant que communicant →
            </Link>
          )}
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard title="Résumé">
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{p.abstract}</p>
            <div className="flex flex-wrap gap-2">{p.keywords.map((k) => <span key={k} className="rounded-full border bg-surface px-2.5 py-1 text-xs">{k}</span>)}</div>
            <p className="text-xs text-muted-foreground">Fichier : <span className="font-medium text-foreground">{p.fileName}</span> · Thématique : {p.track}</p>
          </div>
        </SectionCard>
        <SectionCard title="Auteurs">
          <ul className="flex flex-col gap-3">
            {p.authors.map((a) => (
              <li key={a.email} className="flex flex-col text-sm">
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
                  <span className="text-sm font-semibold">Évaluateur {String.fromCharCode(65 + i)}</span>
                  <ToneBadge tone={r.recommendation === 'refuse' ? 'danger' : r.recommendation === 'accepte' ? 'success' : 'progress'} label={recommendationLabels[r.recommendation]} />
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{r.commentsAuthors}</p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  )
}
