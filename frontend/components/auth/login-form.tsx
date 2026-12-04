'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react'
import { toast } from 'sonner'
import { SimpleSelect } from '@/components/shared/simple-select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { errorMessage } from '@/lib/api'
import { DEMO_PASSWORD, demoAccounts, type LoginKind } from '@/lib/demo-accounts'
import { roleLabels } from '@/lib/roles'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

/** Matricule étudiant : année (4 chiffres) + 8 chiffres. */
const MATRICULE_RE = /^\d{12}$/

export function validateIdentifier(kind: LoginKind, value: string): string | undefined {
  const v = value.trim()
  if (kind === 'etudiant') {
    if (!v) return 'Saisissez votre matricule.'
    if (!/^\d+$/.test(v)) return 'Le matricule ne contient que des chiffres.'
    if (!MATRICULE_RE.test(v)) return `Le matricule comporte 12 chiffres : l’année (4 chiffres) suivie de 8 chiffres (${v.length}/12).`
    const year = Number(v.slice(0, 4))
    if (year < 1960 || year > new Date().getFullYear() + 1) return 'Les 4 premiers chiffres du matricule doivent correspondre à une année valide.'
    return undefined
  }
  if (!/^\S+@\S+\.\S+$/.test(v)) return 'Veuillez saisir une adresse e-mail valide.'
  return undefined
}

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const { login } = useApp()
  const requested = params.get('role')
  const initial = Math.max(0, demoAccounts.findIndex((a) => a.role === requested))
  const [account, setAccount] = useState(requested ? String(initial) : '')
  const [kind, setKind] = useState<LoginKind>(requested ? demoAccounts[initial].kind : 'personnel')
  const [identifier, setIdentifier] = useState(requested ? demoAccounts[initial].identifier : '')
  const [password, setPassword] = useState(requested ? DEMO_PASSWORD : '')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ identifier?: string; password?: string; form?: string }>({})
  const [loading, setLoading] = useState(false)

  function onAccountChange(v: string) {
    setAccount(v)
    const a = demoAccounts[Number(v)]
    if (a) {
      setKind(a.kind)
      setIdentifier(a.identifier)
      setPassword(DEMO_PASSWORD)
      setErrors({})
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    const idError = validateIdentifier(kind, identifier)
    if (idError) next.identifier = idError
    if (password.length < 6) next.password = 'Le mot de passe doit contenir au moins 6 caractères.'
    setErrors(next)
    if (Object.keys(next).length) return
    setLoading(true)
    try {
      const user = await login(identifier.trim(), password)
      toast.success(`Bienvenue, ${user.name}`, { description: user.accountRoleLabel ?? roleLabels[user.role] })
      const next = params.get('next')
      // Redirection interne uniquement (pas de redirection ouverte)
      const target = next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/espace'
      // Le tableau de bord est une application distincte (même origine) : chargement complet de la page.
      if (target === '/dashboard' || target.startsWith('/dashboard/') || target.startsWith('/dashboard?')) window.location.assign(target)
      else router.push(target)
    } catch (err) {
      setErrors({ form: errorMessage(err, 'Connexion impossible.') })
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="role">Compte de démonstration</Label>
        <SimpleSelect
          id="role"
          value={account}
          onChange={onAccountChange}
          placeholder="Pré-remplir avec un compte de démonstration"
          options={demoAccounts.map((a, i) => ({ value: String(i), label: `${a.label} — ${a.name}` }))}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span id="kind-label" className="text-sm font-medium">Je suis</span>
        <div role="radiogroup" aria-labelledby="kind-label" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(['etudiant', 'personnel'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                if (k === kind) return
                setKind(k)
                setIdentifier('')
                setAccount('')
                setErrors({})
              }}
              className={cn(
                'h-9 rounded-md text-sm font-medium transition-colors',
                kind === k ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {k === 'etudiant' ? 'Étudiant' : 'Personnel'}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="identifier">{kind === 'etudiant' ? 'Matricule' : 'Adresse e-mail'}</Label>
        <Input
          id="identifier"
          name={kind === 'etudiant' ? 'matricule' : 'email'}
          type={kind === 'etudiant' ? 'text' : 'email'}
          inputMode={kind === 'etudiant' ? 'numeric' : 'email'}
          autoComplete="username"
          maxLength={kind === 'etudiant' ? 12 : 160}
          placeholder={kind === 'etudiant' ? '202312345678' : undefined}
          value={identifier}
          onChange={(e) => setIdentifier(kind === 'etudiant' ? e.target.value.replace(/\s/g, '') : e.target.value)}
          aria-invalid={!!errors.identifier}
          aria-describedby={errors.identifier ? 'identifier-error' : undefined}
          className="h-10"
        />
        {errors.identifier && <p id="identifier-error" className="text-xs text-destructive">{errors.identifier}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Mot de passe</Label>
          <Link href="/mot-de-passe-oublie" className="text-xs font-medium text-primary hover:underline">
            Mot de passe oublié&nbsp;?
          </Link>
        </div>
        <div className="relative">
          <Input
            id="password"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'password-error' : undefined}
            className="h-10 pr-10"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {errors.password && <p id="password-error" className="text-xs text-destructive">{errors.password}</p>}
      </div>
      {errors.form && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {errors.form}
        </p>
      )}
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <Checkbox defaultChecked />
        Se souvenir de moi
      </label>
      <Button type="submit" disabled={loading} className="h-11">
        {loading ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
        {loading ? 'Connexion…' : 'Se connecter'}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Pas encore de compte&nbsp;?{' '}
        <Link href="/inscription" className="font-medium text-primary hover:underline">Créer un compte</Link>
      </p>
    </form>
  )
}
