'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiFetch, errorMessage } from '@/lib/api'
import { roleLabels } from '@/lib/roles'
import { useApp } from '@/lib/store'

/** Profil de l'utilisateur connecté et changement de mot de passe (les rôles proviennent du serveur). */
export function ProfileView() {
  const { user } = useApp()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!user) return null

  async function changePassword(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setError('8 caractères minimum, dont une lettre et un chiffre.')
    if (next !== confirm) return setError('Les mots de passe ne correspondent pas.')
    setBusy(true)
    try {
      await apiFetch('/auth/change-password', { body: { currentPassword: current, newPassword: next } })
      toast.success('Mot de passe modifié', { description: 'Vos autres sessions ouvertes ont été déconnectées.' })
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const rows: [string, string][] = [
    ['Nom', user.name],
    ...(user.matricule ? ([['Matricule', user.matricule]] as [string, string][]) : []),
    ['Adresse e-mail', user.email ?? '—'],
    ['Profil', user.accountRoleLabel ?? '—'],
    ['Fonction', user.title],
    ['Rattachement', user.affiliation || user.institution || '—'],
  ]

  return (
    <>
      <PageHeader title="Mon profil" description="Informations de votre compte et sécurité de connexion." />
      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Informations du compte">
          <dl className="flex flex-col divide-y text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-2 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="min-w-0 break-words text-right font-medium">{v}</dd>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-2 pt-2.5">
              <dt className="text-muted-foreground">Espaces attribués</dt>
              <dd className="flex flex-wrap justify-end gap-1">
                {(user.roles ?? [user.role]).map((r) => (
                  <Badge key={r} variant={r === user.role ? 'default' : 'secondary'}>{roleLabels[r] ?? r}</Badge>
                ))}
              </dd>
            </div>
          </dl>
        </SectionCard>
        <SectionCard title="Changer le mot de passe" description="Les autres sessions ouvertes seront déconnectées.">
          <form onSubmit={changePassword} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="current-password">Mot de passe actuel</Label>
              <Input id="current-password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="h-10" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-password">Nouveau mot de passe</Label>
              <Input id="new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="h-10" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="confirm-password">Confirmer</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-10" />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy || !current} className="h-10 self-start">
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              Mettre à jour
            </Button>
          </form>
        </SectionCard>
      </div>
    </>
  )
}
