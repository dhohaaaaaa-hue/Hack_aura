'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Archive, BellRing, BookOpen, Check, Download, FileText, Fingerprint, Library, Loader2, Send, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { ToneBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch, downloadFile, errorMessage } from '@/lib/api'
import { formatDate } from '@/lib/labels'
import { useApp } from '@/lib/store'
import { useApi } from '@/lib/use-api'

interface ProceedingsData {
  eventId: string
  eventTitle: string
  proceedings: { title: string; isbn: string | null; doiPrefix: string | null; generatedAt: string; available: boolean } | null
  papers: Array<{ id: string; number: string; title: string; authors: Array<{ name: string; affiliation: string }>; theme: string; keywords: string[]; doi: string | null; pages: string | null; hasFinalVersion: boolean }>
  deposits: Array<{ target: string; status: string; externalRef: string | null; createdAt: string; simulated: boolean }>
}

interface ClosureData {
  finalVersions: { received: number; expected: number; lastAt: string | null; lastReminderAt: string | null }
  steps: Array<{ key: string; label: string; done: boolean; at: string | null }>
}

const stamp = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** W4 — Clôture : étapes franchies, en cours et à venir, chacune horodatée (CDC § 5). */
function ClosureTimeline({ data }: { data: ClosureData }) {
  const current = data.steps.findIndex((s) => !s.done)
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Clôture de la manifestation">
      {data.steps.map((s, i) => {
        const state = s.done ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li key={s.key} className="flex items-start gap-3">
            <span
              className={
                'flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold ' +
                (state === 'done'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : state === 'current'
                    ? 'border-primary bg-background text-primary ring-4 ring-primary/10'
                    : 'border-border bg-background text-muted-foreground')
              }
              aria-hidden
            >
              {state === 'done' ? <Check className="size-4" /> : i + 1}
            </span>
            <div className="text-sm">
              <p className={state === 'todo' ? 'text-muted-foreground' : 'font-medium'}>{s.label}</p>
              <p className="text-xs text-muted-foreground">
                {s.done && s.at
                  ? stamp(s.at)
                  : s.key === 'final'
                    ? `${data.finalVersions.received}/${data.finalVersions.expected} reçue(s)`
                    : state === 'current'
                      ? 'En cours'
                      : 'À venir'}
              </p>
              <span className="sr-only">{state === 'done' ? 'Étape franchie' : state === 'current' ? 'Étape en cours' : 'Étape à venir'}</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function ArchivesView() {
  const { events, user } = useApp()
  const params = useSearchParams()
  const today = new Date().toISOString().slice(0, 10)
  const approved = events.filter((e) => e.status === 'validee').sort((a, b) => b.startDate.localeCompare(a.startDate))
  const [chosen, setChosen] = useState(params.get('event') ?? '')
  const eventId = chosen || approved.find((e) => e.papersCount > 0 && e.startDate <= today)?.id || approved[0]?.id || ''
  const event = approved.find((e) => e.id === eventId)
  const canEdit = !!event?.permissions?.canManageCommittee
  const canSeeReport = canEdit || user?.role === 'doyen' || user?.role === 'rectorat'
  const { data, reload } = useApi<ProceedingsData>(eventId ? `/events/${eventId}/proceedings` : null)
  const closure = useApi<ClosureData>(eventId && canSeeReport ? `/events/${eventId}/closure` : null)
  const [busy, setBusy] = useState<string | null>(null)
  const [prefix, setPrefix] = useState('10.99999')
  const [isbn, setIsbn] = useState('')

  async function action(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      await Promise.all([reload(), closure.reload()])
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const dl = (path: string, name: string) => downloadFile(path, name).catch((err) => toast.error('Téléchargement impossible', { description: errorMessage(err) }))

  if (approved.length === 0)
    return (
      <>
        <PageHeader title="Actes et archives scientifiques" />
        <EmptyState icon={Library} title="Aucune manifestation publiée" description="Les actes sont produits à partir des communications acceptées des manifestations validées." />
      </>
    )

  return (
    <>
      <PageHeader
        title="Actes et archives scientifiques"
        description="Actes PDF avec table des matières, métadonnées bibliographiques, DOI et dépôts dans les archives nationales."
        actions={<SimpleSelect value={eventId} onChange={setChosen} ariaLabel="Manifestation" className="w-80" options={approved.map((e) => ({ value: e.id, label: e.title }))} />}
      />
      {closure.data && (
        <SectionCard
          title="Clôture de la manifestation"
          description="Versions définitives, livre d’actes, archivage BIB, transmission ASJP et rapport final"
          className="mb-6"
          actions={
            canEdit && closure.data.finalVersions.received < closure.data.finalVersions.expected ? (
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => action('remind', () => apiFetch(`/events/${eventId}/final-versions/remind`, { body: {} }), 'Auteurs relancés')}>
                {busy === 'remind' ? <Loader2 className="animate-spin" aria-hidden /> : <BellRing aria-hidden />}
                Relancer les auteurs
              </Button>
            ) : undefined
          }
        >
          <ClosureTimeline data={closure.data} />
          {closure.data.finalVersions.lastReminderAt && (
            <p className="mt-3 text-xs text-muted-foreground">Dernière relance des auteurs : {stamp(closure.data.finalVersions.lastReminderAt)}</p>
          )}
        </SectionCard>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <SectionCard title="Communications acceptées" description={`${data?.papers.length ?? 0} communication(s) retenue(s) pour les actes`}>
          {!data || data.papers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune communication acceptée pour cette manifestation.</p>
          ) : (
            <ol className="-my-2 flex flex-col divide-y">
              {data.papers.map((p) => (
                <li key={p.id} className="flex flex-col gap-1 py-3 text-sm">
                  <span className="font-medium">{p.title}</span>
                  <span className="text-xs text-muted-foreground">{p.authors.map((a) => a.name).join(', ')} · {p.theme}</span>
                  <span className="flex flex-wrap gap-3 font-mono text-[11px] text-muted-foreground">
                    <span>{p.number}</span>
                    {p.pages && <span>p. {p.pages}</span>}
                    {p.doi && <span className="text-primary">doi:{p.doi}</span>}
                    {!p.hasFinalVersion && <span className="font-sans text-amber-700">version définitive non déposée</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </SectionCard>
        <div className="flex flex-col gap-6">
          <SectionCard title="Actes" actions={<BookOpen className="size-5 text-muted-foreground" aria-hidden />}>
            <div className="flex flex-col gap-3 text-sm">
              {data?.proceedings?.available ? (
                <p className="text-muted-foreground">
                  Générés le {formatDate(data.proceedings.generatedAt.slice(0, 10))}
                  {data.proceedings.isbn ? ` · ISBN ${data.proceedings.isbn}` : ''}
                </p>
              ) : (
                <p className="text-muted-foreground">Les actes n’ont pas encore été générés.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {data?.proceedings?.available && (
                  <Button size="sm" onClick={() => dl(`/events/${eventId}/proceedings.pdf`, `actes-${event?.slug}.pdf`)}>
                    <Download aria-hidden />
                    Actes (PDF)
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => dl(`/events/${eventId}/bibliography.bib`, `${event?.slug}.bib`)}>
                  <FileText aria-hidden />
                  BibTeX
                </Button>
              </div>
              {canEdit && (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="doi-prefix" className="text-xs">Préfixe DOI</Label>
                      <Input id="doi-prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} className="h-9" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="isbn" className="text-xs">ISBN (facultatif)</Label>
                      <Input id="isbn" value={isbn} onChange={(e) => setIsbn(e.target.value)} className="h-9" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => action('doi', () => apiFetch(`/events/${eventId}/dois`, { body: { prefix } }), 'DOI attribués (simulation)')}>
                      {busy === 'doi' ? <Loader2 className="animate-spin" aria-hidden /> : <Fingerprint aria-hidden />}
                      Attribuer les DOI
                    </Button>
                    <Button size="sm" disabled={!!busy} onClick={() => action('gen', () => apiFetch(`/events/${eventId}/proceedings/generate`, { body: { isbn: isbn || undefined } }), 'Actes générés')}>
                      {busy === 'gen' ? <Loader2 className="animate-spin" aria-hidden /> : <BookOpen aria-hidden />}
                      Générer les actes
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </SectionCard>
          <SectionCard title="Archivage national" actions={<Archive className="size-5 text-muted-foreground" aria-hidden />}>
            <div className="flex flex-col gap-3 text-sm">
              {(data?.deposits ?? []).length === 0 && <p className="text-muted-foreground">Aucun dépôt effectué.</p>}
              <ul className="flex flex-col gap-2">
                {(data?.deposits ?? []).map((d) => (
                  <li key={d.target + d.createdAt} className="flex items-center justify-between gap-2">
                    <span>{d.target === 'BIB' ? 'Bibliothèque universitaire' : 'ASJP / CERIST'}{d.externalRef ? ` · ${d.externalRef}` : ''}</span>
                    <ToneBadge tone={d.status === 'ACCEPTED' ? 'success' : d.status === 'REJECTED' ? 'danger' : 'pending'} label={d.status === 'ACCEPTED' ? 'Accepté' : d.status === 'REJECTED' ? 'Rejeté' : 'Envoyé'} />
                  </li>
                ))}
              </ul>
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  {(['bib', 'asjp'] as const).map((target) => (
                    <Button key={target} size="sm" variant="outline" disabled={!!busy} onClick={() => action(target, () => apiFetch(`/events/${eventId}/archives/${target}`, { body: {} }), 'Dépôt transmis (simulation)')}>
                      {busy === target ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
                      Déposer {target === 'bib' ? 'BIB' : 'ASJP'}
                    </Button>
                  ))}
                </div>
              )}
              {canSeeReport && (
                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button size="sm" variant="ghost" onClick={() => dl(`/events/${eventId}/final-report`, `rapport-final-${event?.slug}.pdf`)}>
                    <FileText aria-hidden />
                    Rapport final
                  </Button>
                  {canEdit && (
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => action('report', () => apiFetch(`/events/${eventId}/final-report/send`, { body: {} }), 'Rapport final envoyé au doyen et au Rectorat')}>
                      {busy === 'report' ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
                      Envoyer au doyen et au Rectorat
                    </Button>
                  )}
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      </div>
    </>
  )
}
