'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { SiteHeader } from '@/components/site-header'
import { Alert, Button, Field, inputClass } from '@/components/ui'
import { api, ApiError, errorText } from '@/lib/api'

const DEMO = [
  ['Organisatrice (A2)', 'a.bouzid@univ-annaba.dz'],
  ['Directeur de laboratoire (N4)', 'n.farah@univ-annaba.dz'],
  ['Doyen (N2)', 'doyen.fsi@univ-annaba.dz'],
  ['Rectorat (N3)', 'rectorat@univ-annaba.dz'],
  ['Département (N1)', 'chef.info@univ-annaba.dz'],
  ['Présidente du comité', 'k.benmerzoug@univ-annaba.dz'],
  ['Évaluateur interne', 'r.hamdi@univ-annaba.dz'],
  ['Évaluatrice externe (Lyon)', 's.laurent@univ-lyon1.fr'],
  ['Auteur externe (Guelma)', 'w.mansouri@univ-guelma.dz'],
  ['Personnel ATS (A3)', 'ats@univ-annaba.dz'],
  ['Étudiant (A1)', 'etudiant@univ-annaba.dz'],
]

function LoginForm() {
  const router = useRouter()
  const next = useSearchParams().get('next') ?? '/espace'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      await api('/auth/login', { body: { email, password } })
      router.replace(next.startsWith('/') && !next.startsWith('//') ? next : '/espace')
    } catch (err) {
      if (err instanceof ApiError && err.details) setFieldErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])))
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main id="contenu" className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1fr_320px]">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-xl border border-line bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold">Connexion</h1>
        <p className="text-sm text-muted">Espace des organisateurs, du comité scientifique, des auteurs, des participants et des services de validation.</p>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Adresse e-mail" htmlFor="email" error={fieldErrors.email}>
          <input id="email" type="email" autoComplete="username" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!fieldErrors.email} />
        </Field>
        <Field label="Mot de passe" htmlFor="password" error={fieldErrors.password}>
          <input id="password" type="password" autoComplete="current-password" required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!fieldErrors.password} />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </Button>
        <p className="text-sm text-muted">
          Auteur ou participant extérieur à l’université ?{' '}
          <Link href="/inscription-compte" className="font-semibold text-brand-700 underline">
            Créer un compte
          </Link>
        </p>
      </form>
      <aside className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Comptes de démonstration</h2>
        <p className="mt-1 text-xs text-muted">
          Mot de passe : <code className="font-mono font-semibold text-ink">demo1234</code>
        </p>
        <ul className="mt-3 flex flex-col gap-1">
          {DEMO.map(([label, mail]) => (
            <li key={mail}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-white"
                onClick={() => {
                  setEmail(mail)
                  setPassword('demo1234')
                }}
              >
                <span className="font-medium">{label}</span>
                <span className="block truncate text-xs text-muted">{mail}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </main>
  )
}

export default function LoginPage() {
  return (
    <>
      <SiteHeader />
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  )
}
