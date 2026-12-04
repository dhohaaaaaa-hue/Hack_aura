'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react'
import { toast } from 'sonner'
import { SimpleSelect } from '@/components/shared/simple-select'
import { DemoNotice } from '@/components/shared/page-blocks'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { errorMessage } from '@/lib/api'
import { DEMO_PASSWORD, demoAccounts } from '@/lib/demo-accounts'
import { roleLabels } from '@/lib/roles'
import { useApp } from '@/lib/store'

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const { login } = useApp()
  const requested = params.get('role')
  const initial = Math.max(0, demoAccounts.findIndex((a) => a.role === requested))
  const [account, setAccount] = useState(requested ? String(initial) : '')
  const [email, setEmail] = useState(requested ? demoAccounts[initial].email : '')
  const [password, setPassword] = useState(requested ? DEMO_PASSWORD : '')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [loading, setLoading] = useState(false)

  function onAccountChange(v: string) {
    setAccount(v)
    const a = demoAccounts[Number(v)]
    if (a) {
      setEmail(a.email)
      setPassword(DEMO_PASSWORD)
      setErrors({})
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!/^\S+@\S+\.\S+$/.test(email)) next.email = 'Veuillez saisir une adresse e-mail valide.'
    if (password.length < 6) next.password = 'Le mot de passe doit contenir au moins 6 caractères.'
    setErrors(next)
    if (Object.keys(next).length) return
    setLoading(true)
    try {
      const user = await login(email.trim(), password)
      toast.success(`Bienvenue, ${user.name}`, { description: roleLabels[user.role] })
      const next = params.get('next')
      // Redirection interne uniquement (pas de redirection ouverte)
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/espace')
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
        <Label htmlFor="email">Adresse e-mail institutionnelle</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'email-error' : undefined}
          className="h-10"
        />
        {errors.email && <p id="email-error" className="text-xs text-destructive">{errors.email}</p>}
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
      <DemoNotice>
        Les comptes de démonstration utilisent le mot de passe <strong>{DEMO_PASSWORD}</strong>. Vos rôles (auteur, évaluateur…) sont
        attribués par le serveur selon les manifestations auxquelles vous participez.
      </DemoNotice>
      <p className="text-center text-sm text-muted-foreground">
        Pas encore de compte&nbsp;?{' '}
        <Link href="/inscription" className="font-medium text-primary hover:underline">Créer un compte</Link>
      </p>
    </form>
  )
}
