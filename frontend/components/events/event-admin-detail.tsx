'use client'

import Link from 'next/link'
import { CheckCircle2, ClipboardList, FileText, Globe, Paperclip, Pencil, Send, ThumbsUp, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { DecisionButtons } from './decision-panel'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { EventStatusBadge } from '@/components/shared/status-badge'
import { WorkflowTracker } from '@/components/shared/workflow-tracker'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

const actionIcon = { Soumission: Send, Validation: CheckCircle2, Refus: XCircle, 'Demande de correction': ClipboardList, Modification: Pencil }

export function EventAdminDetail({ id }: { id: string }) {
  const { events, user, saveEvent } = useApp()
  const event = events.find((e) => e.id === id)

  if (!event)
    return <EmptyState icon={FileText} title="Manifestation introuvable" description="Elle a peut-être été supprimée ou l’identifiant est incorrect." />

  const isOrganizer = user?.role === 'organisateur'
  const editable = isOrganizer && (event.status === 'brouillon' || event.status === 'a_corriger')

  return (
    <>
      <PageHeader
        title={event.title}
        description={`${event.type} · ${event.laboratory}`}
        actions={
          <>
            {event.status === 'validee' && (
              <Link href={`/manifestations/${event.id}`} className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}>
                <Globe aria-hidden />
                Page publique
              </Link>
            )}
            {editable && (
              <>
                <Link href={`/espace/manifestations/${event.id}/modifier`} className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}>
                  <Pencil aria-hidden />
                  Modifier
                </Link>
                <Button
                  className="h-10 px-4"
                  onClick={() => {
                    saveEvent(event, true)
                    toast.success('Dossier transmis au Décanat', { description: 'Statut : En attente de validation N2.' })
                  }}
                >
                  <Send aria-hidden />
                  {event.status === 'a_corriger' ? 'Renvoyer après corrections' : 'Soumettre pour validation'}
                </Button>
              </>
            )}
            {user?.role === 'directeur_labo' && event.status === 'attente_n2' && (
              <Button variant="outline" className="h-10 px-4" onClick={() => toast.success('Avis favorable transmis au Doyen')}>
                <ThumbsUp aria-hidden />
                Émettre un avis favorable
              </Button>
            )}
          </>
        }
      />

      <SectionCard
        title="Suivi de validation"
        description="Organisateur → Doyen (N2) → Rectorat (N3) → Manifestation validée"
        actions={<EventStatusBadge status={event.status} />}
      >
        <div className="flex flex-col gap-6">
          <WorkflowTracker event={event} />
          <DecisionButtons event={event} />
        </div>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <SectionCard title="Informations de la manifestation">
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {[
              ['Responsable', event.responsible],
              ['Faculté', event.faculty],
              ['Dates', formatDateRange(event.startDate, event.endDate)],
              ['Lieu', event.location],
              ['Date limite de soumission', formatDate(event.submissionDeadline)],
              ['Budget prévisionnel', formatDZD(event.budget)],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1">
                <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                <dd className="text-sm font-medium">{v}</dd>
              </div>
            ))}
            <div className="flex flex-col gap-1 sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">Description</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">{event.description}</dd>
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">Objectifs scientifiques</dt>
              <dd>
                <ul className="flex flex-col gap-1 text-sm">
                  {event.objectives.map((o) => <li key={o} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />{o}</li>)}
                </ul>
              </dd>
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">Thématiques</dt>
              <dd className="flex flex-wrap gap-2">
                {event.themes.map((t) => <span key={t} className="rounded-full border bg-surface px-2.5 py-1 text-xs">{t}</span>)}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <SectionCard title="Historique des décisions">
            {event.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune action enregistrée. Le dossier est encore en brouillon.</p>
            ) : (
              <ol className="flex flex-col gap-5">
                {[...event.history].reverse().map((h, i, arr) => {
                  const Icon = actionIcon[h.action]
                  const negative = h.action === 'Refus' || h.action === 'Demande de correction'
                  return (
                    <li key={h.id} className="relative flex gap-3">
                      {i < arr.length - 1 && <span className="absolute top-9 bottom-[-1.25rem] left-4 w-px bg-border" aria-hidden />}
                      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', negative ? 'bg-brand-red/10 text-brand-red' : 'bg-primary/10 text-primary')}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <p className="text-sm font-semibold">{h.action} · <span className="font-normal text-muted-foreground">{h.level}</span></p>
                        <p className="text-xs text-muted-foreground">{h.actor} — {formatDate(h.date)}</p>
                        {h.comment && <p className="mt-1 rounded-md bg-surface p-2 text-sm leading-relaxed">{h.comment}</p>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </SectionCard>
          <SectionCard title="Documents justificatifs">
            {event.documents.length ? (
              <ul className="flex flex-col divide-y">
                {event.documents.map((d) => (
                  <li key={d} className="flex items-center gap-3 py-2 text-sm">
                    <Paperclip className="size-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1 truncate">{d}</span>
                    <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => toast.info('Téléchargement simulé', { description: d })}>
                      Télécharger
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Aucun document joint.</p>
            )}
          </SectionCard>
        </div>
      </div>
    </>
  )
}
