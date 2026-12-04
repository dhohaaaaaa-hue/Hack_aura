'use client'

import { useState } from 'react'
import { CheckCircle2, CornerUpLeft, Loader2, MessageSquareText, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SimpleSelect } from '@/components/shared/simple-select'
import { apiFetch, errorMessage } from '@/lib/api'
import { eventStatusMeta, formatDZD } from '@/lib/labels'
import { useApp, type EventDecision } from '@/lib/store'
import { AvisButton } from './lab-avis'
import type { ScientificEvent } from '@/lib/types'

type Copy = Record<EventDecision, { title: string; confirm: string; description: string }>
/** Doyen : décision sur la demande (distincte de l'avis du directeur de laboratoire). */
const deanCopy: Copy = {
  valider: { title: 'Accepter la demande', confirm: 'Confirmer l’acceptation', description: 'La demande sera transmise au Rectorat pour validation finale ; l’organisateur et le Rectorat seront notifiés.' },
  corriger: { title: 'Demander des corrections', confirm: 'Renvoyer à l’organisateur', description: 'L’organisateur sera invité à compléter son dossier.' },
  refuser: { title: 'Refuser la demande', confirm: 'Confirmer le refus', description: 'Le motif est obligatoire ; il sera communiqué à l’organisateur et au directeur du laboratoire.' },
}
/** Rectorat : validation finale, puis publication. */
const rectorateCopy: Copy = {
  valider: { title: 'Valider définitivement', confirm: 'Confirmer la validation finale', description: 'La manifestation sera publiée sur la page d’accueil et dans la liste des manifestations.' },
  corriger: { title: 'Demander des corrections', confirm: 'Renvoyer à l’organisateur', description: 'L’organisateur sera invité à compléter son dossier.' },
  refuser: { title: 'Refuser la demande', confirm: 'Confirmer le refus', description: 'Le motif est obligatoire ; il sera communiqué à l’organisateur et au doyen.' },
}

/** Affichage uniquement : le serveur revérifie systématiquement le droit de décider (faculté du doyen, rectorat). */
export function canDecide(role: string | undefined, event: ScientificEvent) {
  if (role === 'doyen') return event.status === 'attente_n2' && event.permissions?.canDecideN2 !== false
  if (role === 'rectorat') return (event.status === 'attente_n3' || event.status === 'validee_n2') && event.permissions?.canDecideN3 !== false
  return false
}

export function canGiveOpinion(role: string | undefined, event: ScientificEvent) {
  return role === 'chef_departement' && !!event.permissions?.canGiveOpinion
}

export function canSubmitAvis(role: string | undefined, event: ScientificEvent) {
  return role === 'directeur_labo' && !!event.permissions?.canSubmitAvis
}

export function DecisionButtons({ event, compact }: { event: ScientificEvent; compact?: boolean }) {
  const { user, decideEvent } = useApp()
  const [decision, setDecision] = useState<EventDecision | null>(null)
  const [comment, setComment] = useState('')
  const [budget, setBudget] = useState('')
  const [budgetCode, setBudgetCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (canSubmitAvis(user?.role, event)) return <AvisButton event={event} compact={compact} />
  if (canGiveOpinion(user?.role, event)) return <OpinionButton event={event} compact={compact} />
  if (!canDecide(user?.role, event)) return null
  const isN3 = user?.role === 'rectorat'
  const copy = isN3 ? rectorateCopy : deanCopy

  async function confirm() {
    if (!decision) return
    if (decision !== 'valider' && comment.trim().length < 10) {
      setError('Un motif d’au moins 10 caractères est requis.')
      return
    }
    if (isN3 && decision === 'valider' && budget && Number.isNaN(Number(budget))) {
      setError('Le budget alloué doit être un montant en DA.')
      return
    }
    setBusy(true)
    try {
      const status = await decideEvent(
        event.id,
        decision,
        comment.trim(),
        isN3 && decision === 'valider'
          ? { budgetAllocated: budget ? Number(budget) : undefined, budgetCode: budgetCode.trim() || undefined }
          : undefined,
      )
      const fn = decision === 'refuser' ? toast.error : toast.success
      fn(`${copy[decision].title} : décision enregistrée`, { description: `Nouveau statut : ${eventStatusMeta[status].label}` })
      setDecision(null)
      setComment('')
      setBudget('')
      setBudgetCode('')
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const size = compact ? 'h-8 px-3' : 'h-10 px-4'

  return (
    <>
      <div className={compact ? 'flex flex-col items-stretch gap-1.5' : 'flex flex-wrap gap-2'}>
        <Button className={size} onClick={() => { setDecision('valider'); setBudget(isN3 && event.budget ? String(event.budget) : '') }}>
          <CheckCircle2 aria-hidden />
          {isN3 ? (compact ? 'Valider' : 'Valider définitivement') : 'Accepter la demande'}
        </Button>
        {/* Dans la liste du doyen : « Accepter » / « Refuser » ; la demande de corrections reste disponible sur la fiche. */}
        {(!compact || isN3) && (
          <Button variant="outline" className={size} onClick={() => setDecision('corriger')}>
            <CornerUpLeft aria-hidden />
            {compact ? 'Corrections' : 'Demander des corrections'}
          </Button>
        )}
        <Button variant="destructive" className={size} onClick={() => setDecision('refuser')}>
          <XCircle aria-hidden />
          Refuser la demande
        </Button>
      </div>
      <Dialog open={!!decision} onOpenChange={(o) => !o && !busy && setDecision(null)}>
        <DialogContent className="sm:max-w-lg">
          {decision && (
            <>
              <DialogHeader>
                <DialogTitle>{copy[decision].title}</DialogTitle>
                <DialogDescription>
                  « {event.title} » — {copy[decision].description}
                </DialogDescription>
              </DialogHeader>
              {isN3 && decision === 'valider' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="decision-budget">Budget alloué (DA)</Label>
                    <Input id="decision-budget" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ''))} className="h-10" />
                    <p className="text-xs text-muted-foreground">Demandé : {formatDZD(event.budget)}</p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="decision-code">Code budgétaire</Label>
                    <Input id="decision-code" value={budgetCode} onChange={(e) => setBudgetCode(e.target.value)} placeholder="Généré automatiquement" className="h-10" />
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label htmlFor="decision-comment">
                  {decision === 'valider' ? 'Commentaire (facultatif)' : 'Motif de la décision'}
                </Label>
                <Textarea
                  id="decision-comment"
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  aria-invalid={!!error}
                  placeholder={decision === 'valider' ? (isN3 ? 'Manifestation inscrite au programme…' : 'Ressources de la faculté disponibles…') : 'Précisez le motif de la décision…'}
                />
                {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
              </div>
              <DialogFooter>
                <Button variant="outline" disabled={busy} onClick={() => setDecision(null)}>Annuler</Button>
                <Button variant={decision === 'refuser' ? 'destructive' : 'default'} disabled={busy} onClick={confirm}>
                  {busy && <Loader2 className="animate-spin" aria-hidden />}
                  {copy[decision].confirm}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

const opinionOptions = [
  { value: 'favorable', label: 'Avis favorable' },
  { value: 'reserve', label: 'Avis favorable avec réserves' },
  { value: 'defavorable', label: 'Avis défavorable' },
]

/** Avis consultatif du chef de département, versé à l'historique du dossier. */
function OpinionButton({ event, compact }: { event: ScientificEvent; compact?: boolean }) {
  const { refreshEvents } = useApp()
  const [open, setOpen] = useState(false)
  const [opinion, setOpinion] = useState('favorable')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function send() {
    if (opinion !== 'favorable' && comment.trim().length < 10) {
      setError('Un motif d’au moins 10 caractères est requis.')
      return
    }
    setBusy(true)
    try {
      await apiFetch(`/events/${event.id}/opinions`, { body: { opinion, comment: comment.trim() } })
      toast.success('Avis transmis', { description: 'Il figure désormais dans l’historique du dossier.' })
      setOpen(false)
      setComment('')
      setError('')
      await refreshEvents()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button className={compact ? 'h-8 px-3' : 'h-10 px-4'} variant="outline" onClick={() => setOpen(true)}>
        <MessageSquareText aria-hidden />
        Émettre un avis
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Avis consultatif</DialogTitle>
            <DialogDescription>« {event.title} » — votre avis est transmis à l’organisateur et visible des instances de validation.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="opinion">Avis</Label>
            <SimpleSelect id="opinion" value={opinion} onChange={(v) => setOpinion(v || 'favorable')} options={opinionOptions} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="opinion-comment">{opinion === 'favorable' ? 'Commentaire (facultatif)' : 'Motif'}</Label>
            <Textarea id="opinion-comment" rows={4} value={comment} onChange={(e) => setComment(e.target.value)} aria-invalid={!!error} />
            {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Annuler</Button>
            <Button disabled={busy} onClick={send}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              Transmettre l’avis
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
