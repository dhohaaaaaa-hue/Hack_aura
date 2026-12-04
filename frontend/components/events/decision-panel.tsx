'use client'

import { useState } from 'react'
import { CheckCircle2, CornerUpLeft, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { eventStatusMeta } from '@/lib/labels'
import { useApp, type EventDecision } from '@/lib/store'
import type { ScientificEvent } from '@/lib/types'

const copy: Record<EventDecision, { title: string; confirm: string; description: string }> = {
  valider: { title: 'Valider la demande', confirm: 'Confirmer la validation', description: 'La manifestation passera à l’étape suivante du circuit.' },
  corriger: { title: 'Demander des corrections', confirm: 'Renvoyer à l’organisateur', description: 'L’organisateur sera invité à compléter son dossier.' },
  refuser: { title: 'Refuser la demande', confirm: 'Confirmer le refus', description: 'Cette décision est définitive pour la présente demande.' },
}

export function canDecide(role: string | undefined, event: ScientificEvent) {
  if (role === 'doyen') return event.status === 'attente_n2'
  if (role === 'rectorat') return event.status === 'attente_n3' || event.status === 'validee_n2'
  return false
}

export function DecisionButtons({ event, compact }: { event: ScientificEvent; compact?: boolean }) {
  const { user, decideEvent } = useApp()
  const [decision, setDecision] = useState<EventDecision | null>(null)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')

  if (!canDecide(user?.role, event)) return null

  function confirm() {
    if (!decision) return
    if (decision !== 'valider' && comment.trim().length < 10) {
      setError('Un motif d’au moins 10 caractères est requis.')
      return
    }
    const status = decideEvent(event.id, decision, comment.trim())
    if (status) {
      const fn = decision === 'refuser' ? toast.error : toast.success
      fn(copy[decision].title.replace('la demande', '').trim() + ' : effectué', { description: `Nouveau statut : ${eventStatusMeta[status].label}` })
    }
    setDecision(null)
    setComment('')
    setError('')
  }

  const size = compact ? 'h-8 px-3' : 'h-10 px-4'

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button className={size} onClick={() => setDecision('valider')}>
          <CheckCircle2 aria-hidden />
          Valider
        </Button>
        <Button variant="outline" className={size} onClick={() => setDecision('corriger')}>
          <CornerUpLeft aria-hidden />
          {compact ? 'Corrections' : 'Demander des corrections'}
        </Button>
        <Button variant="destructive" className={size} onClick={() => setDecision('refuser')}>
          <XCircle aria-hidden />
          Refuser
        </Button>
      </div>
      <Dialog open={!!decision} onOpenChange={(o) => !o && setDecision(null)}>
        <DialogContent className="sm:max-w-lg">
          {decision && (
            <>
              <DialogHeader>
                <DialogTitle>{copy[decision].title}</DialogTitle>
                <DialogDescription>
                  « {event.title} » — {copy[decision].description}
                </DialogDescription>
              </DialogHeader>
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
                  placeholder={decision === 'valider' ? 'Avis favorable du conseil scientifique…' : 'Précisez les éléments à revoir…'}
                />
                {error && <p className="text-xs text-destructive">{error}</p>}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDecision(null)}>Annuler</Button>
                <Button variant={decision === 'refuser' ? 'destructive' : 'default'} onClick={confirm}>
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
