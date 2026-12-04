'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { CheckCircle2, ClipboardList, FilePlus2, FileText, Globe, Loader2, MessageSquareText, Paperclip, Pencil, Send, Upload, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { DecisionButtons } from './decision-panel'
import { EventManagement } from './event-management'
import { LabOpinionsList } from './lab-avis'
import { ProposalPdfActions } from './proposal-pdf-actions'
import { Skeleton } from '@/components/ui/skeleton'
import { apiFetch, downloadFile, errorMessage } from '@/lib/api'
import type { ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { EventStatusBadge } from '@/components/shared/status-badge'
import { WorkflowTracker } from '@/components/shared/workflow-tracker'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

const actionIcon: Record<string, typeof Send> = {
  Soumission: Send,
  Validation: CheckCircle2,
  Refus: XCircle,
  'Demande de correction': ClipboardList,
  Modification: Pencil,
  Création: FilePlus2,
  Avis: MessageSquareText,
}

export function EventAdminDetail({ id }: { id: string }) {
  const { events, refreshEvents } = useApp()
  const { data: event, loading, error, reload } = useApi<ScientificEvent>(`/events/${id}`, { deps: [events] })
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  if (loading && !event)
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )

  if (!event)
    return <EmptyState icon={FileText} title="Manifestation introuvable" description={error ?? 'Elle a peut-être été supprimée ou l’identifiant est incorrect.'} />

  const perms = event.permissions ?? {}
  const editable = !!perms.canSubmit
  const ev = event

  async function submit() {
    setSubmitting(true)
    try {
      const res = await apiFetch<ScientificEvent>(`/events/${ev.id}/submit`, { method: 'POST' })
      toast.success('Proposition soumise', {
        description: res.status === 'attente_avis' ? 'Statut : en attente de l’avis du directeur de laboratoire.' : 'Statut : en attente de la décision du doyen.',
      })
      await refreshEvents()
    } catch (err) {
      toast.error('Transmission impossible', { description: errorMessage(err) })
    } finally {
      setSubmitting(false)
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return
    const form = new FormData()
    for (const f of Array.from(files)) form.append('files', f)
    setUploading(true)
    try {
      await apiFetch(`/events/${ev.id}/documents`, { body: form })
      toast.success('Document(s) ajouté(s) au dossier')
      await reload()
    } catch (err) {
      toast.error('Téléversement refusé', { description: errorMessage(err) })
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  return (
    <>
      <PageHeader
        title={event.title}
        description={`${event.type} · ${event.laboratory}`}
        actions={
          <>
            {perms.canDownloadProposal && <ProposalPdfActions eventId={event.id} className="contents" />}
            {event.status === 'validee' && (
              <Link href={`/manifestations/${event.slug}`} className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}>
                <Globe aria-hidden />
                Page publique
              </Link>
            )}
            {perms.canEdit && (
              <Link href={`/espace/manifestations/${event.id}/modifier`} className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')}>
                <Pencil aria-hidden />
                Modifier
              </Link>
            )}
            {editable && (
              <Button className="h-10 px-4" disabled={submitting} onClick={submit}>
                {submitting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
                {event.status === 'a_corriger' || event.status === 'refusee' ? 'Renvoyer après corrections' : 'Soumettre pour validation'}
              </Button>
            )}
          </>
        }
      />

      <SectionCard
        title="Suivi de validation"
        description="Organisateur → Directeur de laboratoire (avis) → Doyen (décision) → Rectorat (validation finale) → Publication"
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
              ...(event.organizerName ? [['Organisateur', event.organizerName]] : []),
              ['Laboratoire', event.laboratory || '—'],
              ...(event.departmentName ? [['Département', event.departmentName]] : []),
              ['Faculté', event.faculty],
              ['Dates', formatDateRange(event.startDate, event.endDate)],
              ['Lieu', event.location],
              ['Date limite de soumission', formatDate(event.submissionDeadline)],
              ['Soumise le', event.submittedAt ? formatDate(event.submittedAt.slice(0, 10)) : '—'],
              ['Budget prévisionnel', formatDZD(event.budget)],
              ...(event.budgetAllocated != null ? [['Budget alloué par le Rectorat', formatDZD(event.budgetAllocated)]] : []),
              ...(event.budgetCode ? [['Code budgétaire', event.budgetCode]] : []),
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
          {(event.budgetLines?.length ?? 0) > 0 && (
            <div className="mt-6 flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Budget détaillé</h3>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <caption className="sr-only">Budget détaillé de la proposition</caption>
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr><th scope="col" className="px-3 py-2 font-medium">Poste</th><th scope="col" className="px-3 py-2 font-medium">Libellé</th><th scope="col" className="px-3 py-2 text-right font-medium">Montant</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {event.budgetLines!.map((l, i) => (
                      <tr key={i}><td className="px-3 py-2">{l.category}</td><td className="px-3 py-2 text-muted-foreground">{l.label}</td><td className="px-3 py-2 text-right tabular-nums">{formatDZD(l.amount)}</td></tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t bg-muted/30 font-semibold"><td className="px-3 py-2" colSpan={2}>Total demandé</td><td className="px-3 py-2 text-right tabular-nums">{formatDZD(event.budget)}</td></tr></tfoot>
                </table>
              </div>
            </div>
          )}
        </SectionCard>

        <div className="flex flex-col gap-6">
          {event.rejectionReason && (
            <SectionCard title={event.status === 'refusee' ? 'Motif du refus' : 'Corrections demandées'}>
              <p className="text-sm leading-relaxed text-destructive">{event.rejectionReason}</p>
            </SectionCard>
          )}
          {event.status !== 'brouillon' && (
            <SectionCard title="Avis du directeur de laboratoire" description="Document officiel versé au dossier, distinct de la proposition et de la décision du doyen.">
              <LabOpinionsList event={event} />
            </SectionCard>
          )}
          <SectionCard title="Historique des décisions">
            {event.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune action enregistrée. Le dossier est encore en brouillon.</p>
            ) : (
              <ol className="flex flex-col gap-5">
                {[...event.history].reverse().map((h, i, arr) => {
                  const Icon = actionIcon[h.action] ?? CheckCircle2
                  const negative = h.action === 'Refus' || h.action === 'Demande de correction'
                  return (
                    <li key={h.id} className="relative flex gap-3">
                      {i < arr.length - 1 && <span className="absolute top-9 bottom-[-1.25rem] left-4 w-px bg-border" aria-hidden />}
                      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', negative ? 'bg-brand-red/10 text-brand-red' : 'bg-primary/10 text-primary')}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <p className="text-sm font-semibold">{h.action} · <span className="font-normal text-muted-foreground">{h.level}</span></p>
                        <p className="text-xs text-muted-foreground">
                          {h.actor} — {h.timestamp ? new Date(h.timestamp).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : formatDate(h.date)}
                        </p>
                        {h.budgetCode && <p className="text-xs text-muted-foreground">Budget alloué : {formatDZD(h.budgetAllocated ?? 0)} · code {h.budgetCode}</p>}
                        {h.comment && <p className="mt-1 rounded-md bg-surface p-2 text-sm leading-relaxed">{h.comment}</p>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </SectionCard>
          <SectionCard
            title="Documents justificatifs"
            actions={
              perms.canEdit && (
                <>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                    className="sr-only"
                    id="event-docs"
                    onChange={(e) => upload(e.target.files)}
                  />
                  <Button variant="outline" size="sm" disabled={uploading} onClick={() => fileInput.current?.click()}>
                    {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
                    Ajouter
                  </Button>
                </>
              )
            }
          >
            {event.attachments?.length ? (
              <ul className="flex flex-col divide-y">
                {event.attachments.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
                    <Paperclip className="size-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1 truncate">{d.name}</span>
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      onClick={() => downloadFile(`/events/${event.id}/documents/${d.id}`, d.name).catch((err) => toast.error(errorMessage(err)))}
                    >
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

      <EventManagement event={event} onChange={reload} />
    </>
  )
}
