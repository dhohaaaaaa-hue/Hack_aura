'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { SiteHeader } from '@/components/site-header'
import { Alert, Button, Field, inputClass } from '@/components/ui'
import { api, ApiError, errorText } from '@/lib/api'

export default function RegisterAccountPage() {
  const router = useRouter()
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', institution: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const field = (k: keyof typeof f, label: string, type = 'text', auto?: string) => (
    <Field label={label} htmlFor={k} error={errors[k]}>
      <input id={k} type={type} autoComplete={auto} className={inputClass} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={!!errors[k]} />
    </Field>
  )
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErrors({})
    setError(null)
    try {
      await api('/auth/register', { body: f })
      router.replace('/espace')
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])))
      setError(errorText(err))
    }
  }
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-lg px-4 py-10">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-xl border border-line bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold">Créer un compte externe</h1>
          <p className="text-sm text-muted">Pour les auteurs et participants extérieurs à l’université. Les comptes du personnel et des étudiants sont fournis par l’université.</p>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            {field('firstName', 'Prénom', 'text', 'given-name')}
            {field('lastName', 'Nom', 'text', 'family-name')}
          </div>
          {field('email', 'E-mail', 'email', 'email')}
          {field('institution', 'Établissement', 'text', 'organization')}
          {field('password', 'Mot de passe (8 caractères minimum)', 'password', 'new-password')}
          <Button type="submit">Créer mon compte</Button>
        </form>
      </main>
    </>
  )
}
