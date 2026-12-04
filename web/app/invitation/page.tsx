'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { SiteHeader } from '@/components/site-header'
import { Alert, Button, Field, inputClass } from '@/components/ui'
import { api, errorText } from '@/lib/api'

function Accept() {
  const token = useSearchParams().get('token') ?? ''
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.')
    if (password !== confirm) return setError('Les deux mots de passe diffèrent.')
    try {
      await api('/auth/invitations/accept', { body: { token, password } })
      router.replace('/espace')
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <main id="contenu" className="mx-auto max-w-md px-4 py-10">
      <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-line bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold">Rejoindre le comité scientifique</h1>
        <p className="text-sm text-muted">Choisissez votre mot de passe pour activer votre accès.</p>
        {!token && <Alert tone="error">Lien d’invitation incomplet.</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Mot de passe (8 caractères minimum)" htmlFor="pw">
          <input id="pw" type="password" autoComplete="new-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirmation" htmlFor="pw2">
          <input id="pw2" type="password" autoComplete="new-password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <Button type="submit" disabled={!token}>
          Activer mon accès
        </Button>
      </form>
    </main>
  )
}

export default function InvitationPage() {
  return (
    <>
      <SiteHeader />
      <Suspense>
        <Accept />
      </Suspense>
    </>
  )
}
