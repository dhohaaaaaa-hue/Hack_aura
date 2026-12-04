'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Archive, BookOpen, Download, FileText, Fingerprint, Library, Loader2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { DemoNotice, EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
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

export function ArchivesView() {
  const { events } = useApp()
  const params = useSearchParams()
  const today = new Date().toISOString().slice(0, 10)
  const approved = events.filter((e) => e.status === 'validee').sort((a, b) => b.startDate.localeCompare(a.startDate))
  const [chosen, setChosen] = useState(params.get('event') ?? '')
  const eventId = chosen || approved.find((e) => e.papersCount > 0 && e.startDate <= today)?.id || approved[0]?.id || ''
  const event = approved.find((e) => e.id === eventId)
  const canEdit = !!event?.permissions?.canManageCommittee
  const { data, reload } = useApi<ProceedingsData>(eventId ? `/events/${eventId}/proceedings` : null)
  const [busy, setBusy] = useState<string | null>(null)
  const [prefix, setPrefix] = useState('10.99999')
  const [isbn, setIsbn] = useState('')

  async function action(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      await reload()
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
                  <Button size="sm" variant="ghost" onClick={() => dl(`/events/${eventId}/final-report`, `rapport-final-${event?.slug}.pdf`)}>
                    <FileText aria-hidden />
                    Rapport final
                  </Button>
                </div>
              )}
              <DemoNotice>Les API de la bibliothèque (BIB), d’ASJP/CERIST et l’attribution DOI sont simulées : aucun système externe n’est contacté.</DemoNotice>
            </div>
          </SectionCard>
        </div>
      </div>
    </>
  )
}
