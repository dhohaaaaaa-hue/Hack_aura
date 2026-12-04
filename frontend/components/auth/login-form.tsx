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
import { demoUsers } from '@/lib/mock-data'
import { allRoles, roleLabels } from '@/lib/roles'
import { useApp } from '@/lib/store'
import type { Role } from '@/lib/types'

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const { login } = useApp()
  const requested = params.get('role') as Role | null
  const [role, setRole] = useState<Role>(requested && allRoles.includes(requested) ? requested : 'organisateur')
  const [email, setEmail] = useState(demoUsers[role].email)
  const [password, setPassword] = useState('demo2026')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [loading, setLoading] = useState(false)

  function onRoleChange(r: string) {
    setRole(r as Role)
    setEmail(demoUsers[r as Role].email)
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!/^\S+@\S+\.\S+$/.test(email)) next.email = 'Veuillez saisir une adresse e-mail valide.'
    if (password.length < 6) next.password = 'Le mot de passe doit contenir au moins 6 caractères.'
    setErrors(next)
    if (Object.keys(next).length) return
    setLoading(true)
    await new Promise((r) => setTimeout(r, 600))
    login(role)
    toast.success(`Bienvenue, ${demoUsers[role].name}`, { description: roleLabels[role] })
    router.push(params.get('next') || '/espace')
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="role">Profil de démonstration</Label>
        <SimpleSelect
          id="role"
          value={role}
          onChange={onRoleChange}
          options={allRoles.map((r) => ({ value: r, label: roleLabels[r] }))}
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
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <Checkbox defaultChecked />
        Se souvenir de moi
      </label>
      <Button type="submit" disabled={loading} className="h-11">
        {loading ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
        {loading ? 'Connexion…' : 'Se connecter'}
      </Button>
      <DemoNotice>
        Choisissez un profil pour explorer l’espace correspondant. Aucune authentification réelle n’est effectuée.
      </DemoNotice>
      <p className="text-center text-sm text-muted-foreground">
        Pas encore de compte&nbsp;?{' '}
        <Link href="/inscription" className="font-medium text-primary hover:underline">Créer un compte</Link>
      </p>
    </form>
  )
}
