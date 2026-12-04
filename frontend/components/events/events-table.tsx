'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, useMemo, useState } from 'react'
import { CalendarPlus, CalendarX2, ChevronDown, ChevronLeft, ChevronRight, Eye, FileDown, Globe, History, MoreHorizontal, Pencil, Search } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { EventStatusBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DecisionButtons } from './decision-panel'
import { LabOpinionsList } from './lab-avis'
import { eventStatusMeta, formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { API_BASE } from '@/lib/api'
import { useApp } from '@/lib/store'
import type { Paged } from '@/lib/api'
import type { ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 5

export function EventsTable({ mode = 'all' }: { mode?: 'all' | 'validations' }) {
  const router = useRouter()
  const { events, user } = useApp()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<string>('tous')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<string | null>(null)

  // Le périmètre est calculé par le serveur selon les rôles réels (organisateur, laboratoire, faculté, rectorat).
  const opinionMode = mode === 'validations' && (user?.role === 'directeur_labo' || user?.role === 'chef_departement')
  const reviewCols = mode === 'validations'
  const scope =
    mode === 'validations' && !opinionMode ? 'to_validate' : user?.role === 'organisateur' || user?.role === 'directeur_labo' ? 'mine' : 'all'
  const { data, loading, error } = useApi<Paged<ScientificEvent>>(user ? `/events?scope=${scope}&pageSize=200` : null, { deps: [events] })

  const scoped = useMemo(() => {
    let list = data?.items ?? []
    if (opinionMode) list = list.filter((e) => (user?.role === 'directeur_labo' ? e.permissions?.canSubmitAvis : e.permissions?.canGiveOpinion))
    return list
  }, [data, opinionMode, user?.role])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scoped
      .filter((e) => status === 'tous' || e.status === status)
      .filter((e) => !q || `${e.title} ${e.laboratory} ${e.responsible} ${e.organizerName ?? ''} ${e.departmentName ?? ''}`.toLowerCase().includes(q))
  }, [scoped, query, status])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const canCreate = user?.role === 'organisateur' || user?.role === 'directeur_labo'
  const editable = (e: ScientificEvent) => !!e.permissions?.canEdit && e.status !== 'validee'

  return (
    <>
      <PageHeader
        title={mode === 'validations' ? (user?.role === 'directeur_labo' ? 'Avis à émettre' : user?.role === 'doyen' ? 'Demandes à accepter' : 'Demandes à valider') : 'Manifestations'}
        description={
          mode === 'validations'
            ? user?.role === 'rectorat'
              ? 'Demandes acceptées par les doyens, en attente de votre validation finale. La manifestation est publiée après votre validation.'
              : user?.role === 'directeur_labo'
                ? 'Propositions soumises pour votre laboratoire. Consultez le dossier et ses documents, puis déposez votre avis officiel (PDF) : il est transmis au doyen.'
                : user?.role === 'chef_departement'
                ? 'Manifestations du département en cours de validation. Votre avis est consultatif.'
                : 'Demandes soumises pour votre faculté, avec l’avis du directeur de laboratoire. Acceptez la demande (transmission au Rectorat) ou refusez-la avec un motif.'
            : 'Consultez, filtrez et suivez l’ensemble des manifestations et leur statut de validation.'
        }
        actions={
          canCreate && (
            <Link href="/espace/manifestations/nouvelle" className={cn(buttonVariants(), 'h-10 px-4')}>
              <CalendarPlus aria-hidden />
              Nouvelle proposition
            </Link>
          )
        }
      />

      <div className="flex flex-col rounded-xl border bg-card shadow-xs">
        <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1) }}
              placeholder="Rechercher une manifestation, un laboratoire, un responsable…"
              className="h-10 pl-9"
              aria-label="Rechercher"
            />
          </div>
          {mode === 'all' && (
            <SimpleSelect
              value={status}
              onChange={(v) => { setStatus(v || 'tous'); setPage(1) }}
              ariaLabel="Filtrer par statut"
              className="md:w-64"
              options={[{ value: 'tous', label: 'Tous les statuts' }, ...Object.entries(eventStatusMeta).map(([k, v]) => ({ value: k, label: v.label }))]}
            />
          )}
        </div>

        {loading && !data ? (
          <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-live="polite">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : error && !data ? (
          <div className="p-6">
            <EmptyState icon={CalendarX2} title="Chargement impossible" description={error} />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={CalendarX2}
              title={mode === 'validations' ? 'Aucune demande en attente' : 'Aucune manifestation trouvée'}
              description={mode === 'validations' ? 'Toutes les demandes ont été traitées. Vous serez notifié des prochaines.' : 'Essayez d’autres critères de recherche.'}
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-72 pl-4">Manifestation</TableHead>
                <TableHead>Dates</TableHead>
                <TableHead>Soumise le</TableHead>
                <TableHead className="hidden lg:table-cell">{reviewCols ? 'Documents' : 'Budget'}</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => (
                <Fragment key={e.id}>
                <TableRow>
                  <TableCell className="pl-4 whitespace-normal">
                    <Link href={`/espace/manifestations/${e.id}`} className="flex flex-col gap-0.5 hover:text-primary">
                      <span className="line-clamp-1 font-medium">{e.title}</span>
                      <span className="text-xs text-muted-foreground">{e.type} · {e.laboratory}</span>
                      {reviewCols && e.organizerName && <span className="text-xs text-muted-foreground">Organisateur : {e.organizerName}</span>}
                      {reviewCols && <span className="text-xs text-muted-foreground">{[e.departmentName, e.facultyName ?? e.faculty].filter(Boolean).join(' · ')}</span>}
                    </Link>
                  </TableCell>

                  <TableCell className="text-sm text-muted-foreground">{formatDateRange(e.startDate, e.endDate)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{e.submittedAt ? formatDate(e.submittedAt.slice(0, 10)) : '—'}</TableCell>
                  {reviewCols ? (
                    <TableCell className="hidden whitespace-normal lg:table-cell">
                      <div className="flex flex-col items-start gap-1">
                        {e.permissions?.canDownloadProposal && (
                          <button type="button" onClick={() => window.open(`${API_BASE}/events/${e.id}/proposal.pdf`, '_blank', 'noopener')} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                            <FileDown className="size-3.5" aria-hidden />
                            Proposition (PDF)
                          </button>
                        )}
                        <span className="text-xs text-muted-foreground">{e.attachments?.length ?? e.documents.length} pièce{(e.attachments?.length ?? e.documents.length) > 1 ? 's' : ''} jointe{(e.attachments?.length ?? e.documents.length) > 1 ? 's' : ''}</span>
                        {user?.role !== 'directeur_labo' && <LabOpinionsList event={e} compact />}
                      </div>
                    </TableCell>
                  ) : (
                    <TableCell className="hidden text-sm tabular-nums lg:table-cell">{formatDZD(e.budget)}</TableCell>
                  )}
                  <TableCell className="whitespace-normal">
                    <div className="flex max-w-48 flex-col items-start gap-1">
                      <EventStatusBadge status={e.status} className="h-auto min-h-6 py-0.5 whitespace-normal" />
                      {e.rejectionReason && (
                        <span className="line-clamp-2 text-xs text-destructive" title={e.rejectionReason}>
                          Motif : {e.rejectionReason}
                        </span>
                      )}
                      {e.history.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setOpen(open === e.id ? null : e.id)}
                          aria-expanded={open === e.id}
                          aria-controls={`history-${e.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          <History className="size-3.5" aria-hidden />
                          Historique ({e.history.length})
                          <ChevronDown className={cn('size-3.5 transition-transform', open === e.id && 'rotate-180')} aria-hidden />
                        </button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    {mode === 'validations' ? (
                      <div className="flex justify-end"><DecisionButtons event={e} compact /></div>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }))} aria-label={`Actions pour ${e.title}`}>
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem onClick={() => router.push(`/espace/manifestations/${e.id}`)}><Eye aria-hidden />Voir le détail</DropdownMenuItem>
                          {editable(e) && (
                            <DropdownMenuItem onClick={() => router.push(`/espace/manifestations/${e.id}/modifier`)}><Pencil aria-hidden />Modifier</DropdownMenuItem>
                          )}
                          {e.permissions?.canDownloadProposal && (
                            <DropdownMenuItem onClick={() => window.open(`${API_BASE}/events/${e.id}/proposal.pdf`, '_blank', 'noopener')}><FileDown aria-hidden />Fiche de proposition (PDF)</DropdownMenuItem>
                          )}
                          {e.status === 'validee' && (
                            <DropdownMenuItem onClick={() => router.push(`/manifestations/${e.slug}`)}><Globe aria-hidden />Page publique</DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
                {open === e.id && (
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell colSpan={6} className="px-4 py-3 whitespace-normal">
                      <ol id={`history-${e.id}`} aria-label={`Historique de validation — ${e.title}`} className="flex flex-col gap-2">
                        {[...e.history].reverse().map((h) => (
                          <li key={h.id} className="flex flex-col gap-0.5 border-l-2 border-primary/40 pl-3 text-sm">
                            <span className="font-medium text-foreground">
                              {h.action} — {h.level}
                              <span className="font-normal text-muted-foreground"> · {h.timestamp ? new Date(h.timestamp).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : formatDate(h.date)}</span>
                            </span>
                            <span className="text-muted-foreground">{h.actor}{h.comment ? ` : ${h.comment}` : ''}</span>
                          </li>
                        ))}
                      </ol>
                    </TableCell>
                  </TableRow>
                )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        )}

        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
          <span>{filtered.length} résultat{filtered.length > 1 ? 's' : ''} · page {current} / {pages}</span>
          <div className="flex gap-1">
            <Button variant="outline" size="icon" disabled={current === 1} onClick={() => setPage(current - 1)} aria-label="Page précédente"><ChevronLeft /></Button>
            <Button variant="outline" size="icon" disabled={current === pages} onClick={() => setPage(current + 1)} aria-label="Page suivante"><ChevronRight /></Button>
          </div>
        </div>
      </div>
    </>
  )
}
