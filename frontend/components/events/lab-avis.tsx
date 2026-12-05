'use client'

import { useRef, useState } from 'react'
import { FileCheck2, FileDown, Loader2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SimpleSelect } from '@/components/shared/simple-select'
import { apiFetch, downloadFile, errorMessage, MAX_UPLOAD_MB } from '@/lib/api'
import { useApp } from '@/lib/store'
import type { LabOpinion, ScientificEvent } from '@/lib/types'
import { cn } from '@/lib/utils'

const opinionOptions = [
  { value: 'favorable', label: 'Avis favorable' },
  { value: 'reserve', label: 'Avis favorable avec réserves' },
  { value: 'defavorable', label: 'Avis défavorable' },
]

const toneClass: Record<LabOpinion['opinion'], string> = {
  favorable: 'bg-primary/10 text-primary',
  reserve: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  defavorable: 'bg-brand-red/10 text-brand-red',
}

export function downloadAvis(eventId: string, a: LabOpinion) {
  downloadFile(`/events/${eventId}/avis/${a.id}/file`, a.fileName).catch((err) => toast.error('Téléchargement impossible', { description: errorMessage(err) }))
}

/** Avis officiel du directeur de laboratoire (lecture / téléchargement), distinct de la décision du doyen. */
export function LabOpinionsList({ event, compact }: { event: ScientificEvent; compact?: boolean }) {
  const list = event.labOpinions ?? []
  if (!list.length) {
    if (compact) return <span className="text-xs text-muted-foreground">{event.status === 'attente_avis' ? 'Avis attendu' : 'Sans avis de laboratoire'}</span>
    return (
      <p className="text-sm text-muted-foreground">
        {event.status === 'attente_avis'
          ? 'Le directeur du laboratoire n’a pas encore déposé son avis.'
          : 'Aucun avis de laboratoire pour ce dossier (pas de laboratoire de l’université, ou proposition déposée par le directeur lui-même).'}
      </p>
    )
  }
  if (compact)
    return (
      <div className="flex flex-col items-start gap-1">
        {list.map((a) => (
          <button key={a.id} type="button" onClick={() => downloadAvis(event.id, a)} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" title={`${a.label} — ${a.author}`}>
            <FileDown className="size-3.5" aria-hidden />
            {a.label}
          </button>
        ))}
      </div>
    )
  return (
    <ul className="flex flex-col gap-3">
      {list.map((a) => (
        <li key={a.id} className="flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', toneClass[a.opinion])}>{a.label}</span>
            <span className="text-xs text-muted-foreground">
              {a.author} — {new Date(a.timestamp).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}
            </span>
          </div>
          {a.comment && <p className="text-sm leading-relaxed">{a.comment}</p>}
          <Button variant="outline" size="sm" className="self-start" onClick={() => downloadAvis(event.id, a)}>
            <FileDown aria-hidden />
            {a.fileName}
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** Dépôt de l'avis officiel (PDF signé) par le directeur du laboratoire porteur ; le dossier est ensuite transmis au doyen. */
export function AvisButton({ event, compact }: { event: ScientificEvent; compact?: boolean }) {
  const { refreshEvents, refreshNotifications } = useApp()
  const [open, setOpen] = useState(false)
  const [opinion, setOpinion] = useState('favorable')
  const [comment, setComment] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function send() {
    if (!file) return setError('Joignez le document d’avis signé (PDF).')
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return setError('L’avis doit être un document PDF.')
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return setError(`Le document dépasse ${MAX_UPLOAD_MB} Mo.`)
    if (opinion !== 'favorable' && comment.trim().length < 10) return setError('Un motif d’au moins 10 caractères est requis pour un avis réservé ou défavorable.')
    const form = new FormData()
    form.append('opinion', opinion)
    form.append('comment', comment.trim())
    form.append('file', file)
    setBusy(true)
    try {
      await apiFetch(`/events/${event.id}/avis`, { body: form })
      toast.success('Avis déposé', { description: 'Le dossier est transmis au doyen pour décision.' })
      setOpen(false)
      setComment('')
      setFile(null)
      setError('')
      await Promise.all([refreshEvents(), refreshNotifications()])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button className={compact ? 'h-8 px-3' : 'h-10 px-4'} onClick={() => setOpen(true)}>
        <FileCheck2 aria-hidden />
        Déposer l’avis
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Avis du directeur de laboratoire</DialogTitle>
            <DialogDescription>
              « {event.title} » — joignez l’avis officiel signé (PDF). Il est versé au dossier, distinct de la proposition, puis le dossier est transmis au doyen.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="avis-opinion">Sens de l’avis</Label>
            <SimpleSelect id="avis-opinion" value={opinion} onChange={(v) => setOpinion(v || 'favorable')} options={opinionOptions} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="avis-file">Document d’avis (PDF, {MAX_UPLOAD_MB} Mo max.)</Label>
            <input ref={input} id="avis-file" type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError('') }} />
            <Button type="button" variant="outline" className="h-10 justify-start" onClick={() => input.current?.click()}>
              <Upload aria-hidden />
              <span className="truncate">{file ? file.name : 'Choisir le fichier PDF…'}</span>
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="avis-comment">{opinion === 'favorable' ? 'Commentaire (facultatif)' : 'Motif'}</Label>
            <Textarea id="avis-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} aria-invalid={!!error} />
            {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Annuler</Button>
            <Button disabled={busy} onClick={send}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              Déposer et transmettre au doyen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
