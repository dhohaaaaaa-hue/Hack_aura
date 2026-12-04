'use client'

import { Upload } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, Card } from '@/components/ui'
import { api, date, errorText } from '@/lib/api'

/** M7 (bonus) : dépôt de la version finale d'une communication acceptée, pour le livre d'actes. */
export function FinalVersion({ id, final, onDone }: { id: string; final: { name: string | null; at: string } | null | undefined; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!file) return setError('Choisissez le fichier PDF de la version finale.')
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      await api(`/submissions/${id}/final`, { form })
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title="Version finale pour les actes" description="Votre communication est acceptée : déposez la version corrigée (PDF) qui figurera dans le livre d’actes.">
      {final && <Alert tone="success">Version finale reçue le {date(final.at, true)}{final.name ? ` (${final.name})` : ''}. Vous pouvez la remplacer jusqu’à la génération des actes.</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={send} className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="final-file" className="sr-only">
          Fichier PDF
        </label>
        <input id="final-file" type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
        <Button type="submit" disabled={busy}>
          <Upload className="size-4" aria-hidden /> {final ? 'Remplacer' : 'Déposer la version finale'}
        </Button>
      </form>
    </Card>
  )
}
