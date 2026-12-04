'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { CalendarPlus, CalendarX2, ChevronLeft, ChevronRight, Eye, Globe, MoreHorizontal, Pencil, Search } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { EventStatusBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DecisionButtons } from './decision-panel'
import { eventStatusMeta, formatDateRange, formatDZD } from '@/lib/labels'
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

  // Le périmètre est calculé par le serveur selon les rôles réels (organisateur, laboratoire, faculté, rectorat).
  const opinionMode = mode === 'validations' && (user?.role === 'directeur_labo' || user?.role === 'chef_departement')
  const scope =
    mode === 'validations' && !opinionMode ? 'to_validate' : user?.role === 'organisateur' || user?.role === 'directeur_labo' ? 'mine' : 'all'
  const { data, loading, error } = useApi<Paged<ScientificEvent>>(user ? `/events?scope=${scope}&pageSize=200` : null, { deps: [events] })

  const scoped = useMemo(() => {
    let list = data?.items ?? []
    if (opinionMode) list = list.filter((e) => e.permissions?.canGiveOpinion)
    return list
  }, [data, opinionMode])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scoped
      .filter((e) => status === 'tous' || e.status === status)
      .filter((e) => !q || `${e.title} ${e.laboratory} ${e.responsible}`.toLowerCase().includes(q))
  }, [scoped, query, status])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const canCreate = user?.role === 'organisateur' || user?.role === 'directeur_labo'
  const editable = (e: ScientificEvent) => !!e.permissions?.canEdit && e.status !== 'validee'

  return (
    <>
      <PageHeader
        title={mode === 'validations' ? (user?.role === 'directeur_labo' ? 'Avis à émettre' : 'Demandes à valider') : 'Manifestations'}
        description={
          mode === 'validations'
            ? user?.role === 'rectorat'
              ? 'Demandes validées par les Doyens, en attente de votre validation finale (N3).'
              : user?.role === 'directeur_labo'
                ? 'Manifestations du laboratoire en cours d’examen par le Décanat. Votre avis est consultatif.'
                : user?.role === 'chef_departement'
                ? 'Manifestations du département en cours de validation. Votre avis (N1) est consultatif.'
                : 'Demandes transmises par les organisateurs de la faculté, en attente de validation N2.'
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
                <TableHead className="hidden lg:table-cell">Budget</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="pl-4 whitespace-normal">
                    <Link href={`/espace/manifestations/${e.id}`} className="flex flex-col gap-0.5 hover:text-primary">
                      <span className="line-clamp-1 font-medium">{e.title}</span>
                      <span className="text-xs text-muted-foreground">{e.type} · {e.laboratory}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDateRange(e.startDate, e.endDate)}</TableCell>
                  <TableCell className="hidden text-sm tabular-nums lg:table-cell">{formatDZD(e.budget)}</TableCell>
                  <TableCell><EventStatusBadge status={e.status} /></TableCell>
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
                          {e.status === 'validee' && (
                            <DropdownMenuItem onClick={() => router.push(`/manifestations/${e.slug}`)}><Globe aria-hidden />Page publique</DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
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
