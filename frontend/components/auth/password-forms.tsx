'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Check, Loader2, MailCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { SimpleSelect } from '@/components/shared/simple-select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Veuillez saisir une adresse e-mail valide.')
    setError('')
    setLoading(true)
    await new Promise((r) => setTimeout(r, 700))
    setLoading(false)
    setSent(true)
  }

  if (sent)
    return (
      <div className="flex flex-col gap-4 rounded-xl border bg-surface p-6">
        <MailCheck className="size-8 text-primary" aria-hidden />
        <div className="flex flex-col gap-1">
          <p className="font-semibold">Vérifiez votre boîte de réception</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Si un compte est associé à <span className="font-medium text-foreground">{email}</span>, un lien de réinitialisation
            valable 30 minutes vient d’être envoyé.
          </p>
        </div>
        <Link href="/reinitialiser-mot-de-passe" className="text-sm font-medium text-primary hover:underline">
          Simuler l’ouverture du lien →
        </Link>
      </div>
    )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Adresse e-mail</Label>
        <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} className="h-10" placeholder="prenom.nom@univ-annaba.dz" />
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
      <Button type="submit" disabled={loading} className="h-11">
        {loading && <Loader2 className="animate-spin" aria-hidden />}
        Envoyer le lien de réinitialisation
      </Button>
      <Link href="/connexion" className="text-center text-sm font-medium text-primary hover:underline">Retour à la connexion</Link>
    </form>
  )
}

function Rule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={cn('flex items-center gap-2 text-xs', ok ? 'text-primary' : 'text-muted-foreground')}>
      {ok ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
      {label}
    </li>
  )
}

export function ResetPasswordForm() {
  const router = useRouter()
  const [pwd, setPwd] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const rules = { length: pwd.length >= 8, upper: /[A-Z]/.test(pwd), digit: /\d/.test(pwd) }
  const valid = Object.values(rules).every(Boolean) && pwd === confirm

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (!valid) return
    toast.success('Mot de passe mis à jour', { description: 'Vous pouvez maintenant vous connecter.' })
    router.push('/connexion')
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="pwd">Nouveau mot de passe</Label>
        <Input id="pwd" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} className="h-10" autoComplete="new-password" />
        <ul className="flex flex-col gap-1 pt-1" aria-label="Règles du mot de passe">
          <Rule ok={rules.length} label="Au moins 8 caractères" />
          <Rule ok={rules.upper} label="Une lettre majuscule" />
          <Rule ok={rules.digit} label="Un chiffre" />
        </ul>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="confirm">Confirmer le mot de passe</Label>
        <Input id="confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={submitted && pwd !== confirm} className="h-10" autoComplete="new-password" />
        {submitted && pwd !== confirm && <p className="text-xs text-destructive">Les mots de passe ne correspondent pas.</p>}
      </div>
      <Button type="submit" className="h-11">Réinitialiser le mot de passe</Button>
    </form>
  )
}

export function RegisterForm() {
  const router = useRouter()
  const [form, setForm] = useState({ prenom: '', nom: '', email: '', etablissement: 'Université Badji Mokhtar – Annaba', statut: '', pwd: '' })
  const [accept, setAccept] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.prenom) next.prenom = 'Champ requis'
    if (!form.nom) next.nom = 'Champ requis'
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Adresse e-mail invalide'
    if (!form.statut) next.statut = 'Veuillez préciser votre statut'
    if (form.pwd.length < 8) next.pwd = '8 caractères minimum'
    if (!accept) next.accept = 'Vous devez accepter les conditions d’utilisation'
    setErrors(next)
    if (Object.keys(next).length) return
    toast.success('Compte créé', { description: 'Un e-mail de confirmation vous a été envoyé (simulation).' })
    router.push('/connexion?role=participant')
  }

  const field = (k: keyof typeof form, label: string, type = 'text', auto?: string) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} type={type} autoComplete={auto} value={form[k]} onChange={(e) => set(k)(e.target.value)} aria-invalid={!!errors[k]} className="h-10" />
      {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
    </div>
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field('prenom', 'Prénom', 'text', 'given-name')}
        {field('nom', 'Nom', 'text', 'family-name')}
      </div>
      {field('email', 'Adresse e-mail', 'email', 'email')}
      {field('etablissement', 'Établissement de rattachement', 'text', 'organization')}
      <div className="flex flex-col gap-2">
        <Label htmlFor="statut">Statut</Label>
        <SimpleSelect
          id="statut"
          value={form.statut}
          onChange={set('statut')}
          invalid={!!errors.statut}
          options={[
            { value: 'enseignant', label: 'Enseignant-chercheur' },
            { value: 'doctorant', label: 'Doctorant' },
            { value: 'etudiant', label: 'Étudiant en master' },
            { value: 'professionnel', label: 'Professionnel / industriel' },
          ]}
        />
        {errors.statut && <p className="text-xs text-destructive">{errors.statut}</p>}
      </div>
      {field('pwd', 'Mot de passe', 'password', 'new-password')}
      <label className="flex items-start gap-2 text-sm text-muted-foreground">
        <Checkbox checked={accept} onCheckedChange={(v) => setAccept(!!v)} className="mt-0.5" />
        J’accepte les conditions d’utilisation et la politique de confidentialité de la plateforme.
      </label>
      {errors.accept && <p className="-mt-2 text-xs text-destructive">{errors.accept}</p>}
      <Button type="submit" className="h-11">Créer mon compte</Button>
      <p className="text-center text-sm text-muted-foreground">
        Déjà inscrit&nbsp;? <Link href="/connexion" className="font-medium text-primary hover:underline">Se connecter</Link>
      </p>
    </form>
  )
}
