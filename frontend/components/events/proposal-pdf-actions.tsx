'use client'

import { useState } from 'react'
import { FileDown, Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { downloadFile, errorMessage, printFile } from '@/lib/api'

/**
 * « Télécharger PDF » et « Imprimer » la fiche de proposition (informations, budget détaillé,
 * informations administratives). Le PDF est généré par le serveur à partir de la DERNIÈRE version
 * enregistrée ; `prepare` permet d'enregistrer le formulaire juste avant (renvoie l'identifiant).
 */
export function ProposalPdfActions({ eventId, prepare, className }: { eventId?: string; prepare?: () => Promise<string | undefined>; className?: string }) {
  const [busy, setBusy] = useState<'pdf' | 'print' | null>(null)

  async function run(kind: 'pdf' | 'print') {
    setBusy(kind)
    try {
      const id = prepare ? await prepare() : eventId
      if (!id) return
      const path = `/events/${id}/proposal.pdf`
      if (kind === 'pdf') await downloadFile(path, 'proposition.pdf')
      else await printFile(path)
    } catch (err) {
      toast.error(kind === 'pdf' ? 'Téléchargement impossible' : 'Impression impossible', { description: errorMessage(err) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={className ?? 'flex flex-wrap gap-2'}>
      <Button type="button" variant="outline" className="h-10 px-4" disabled={!!busy} onClick={() => run('pdf')}>
        {busy === 'pdf' ? <Loader2 className="animate-spin" aria-hidden /> : <FileDown aria-hidden />}
        Télécharger PDF
      </Button>
      <Button type="button" variant="outline" className="h-10 px-4" disabled={!!busy} onClick={() => run('print')}>
        {busy === 'print' ? <Loader2 className="animate-spin" aria-hidden /> : <Printer aria-hidden />}
        Imprimer
      </Button>
    </div>
  )
}
