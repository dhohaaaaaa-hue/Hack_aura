'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { ArrowLeft, BarChart3, CalendarRange, FlaskConical, GraduationCap, History, ListChecks, Loader2, Lock, Menu, Target, Users, Wallet, X } from 'lucide-react'
import { api, SITE } from '@/lib/api'
import { useDashboard } from '@/lib/data'
import { DASHBOARD_ROLES, ROLE_LABELS } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Button } from './ui'

const NAV = [
  { href: '/', label: 'Vue d’ensemble', icon: BarChart3 },
  { href: '/manifestations', label: 'Manifestations', icon: CalendarRange },
  { href: '/evaluation', label: 'Évaluation scientifique', icon: FlaskConical, needs: 'scientific' as const },
  { href: '/inscriptions', label: 'Inscriptions et négociations', icon: ListChecks },
  { href: '/participation', label: 'Présences', icon: Users },
  { href: '/enseignants', label: 'Enseignants', icon: GraduationCap },
  { href: '/historique', label: 'Historique', icon: History },
  { href: '/finances', label: 'Finances', icon: Wallet, needs: 'financial' as const },
  { href: '/objectifs', label: 'Objectifs annuels', icon: Target },
]

const thisYear = new Date().getFullYear()
const YEARS = [thisYear - 1, thisYear, thisYear + 1]

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <Image src="/dashboard/images/logo-ubma.png" alt="Logo de l’Université Badji Mokhtar – Annaba" width={44} height={36} className="object-contain" priority />
      <div className="leading-tight">
        <p className="font-heading text-sm font-bold">Tableau de bord</p>
        <p className="text-xs text-muted-foreground">Manifestations scientifiques</p>
      </div>
    </div>
  )
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, year, setYear, switchRole } = useDashboard()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  if (state.status === 'loading')
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement du tableau de bord…
      </div>
    )
  if (state.status === 'error')
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-semibold">Impossible de charger le tableau de bord.</p>
        <p className="text-sm text-muted-foreground">{state.message}</p>
        <Button onClick={() => window.location.reload()}>Réessayer</Button>
      </div>
    )

  const me = state.me
  const switchable = me.roles.filter((r) => (DASHBOARD_ROLES as readonly string[]).includes(r))

  if (state.status === 'forbidden')
    return (
      <div className="flex min-h-dvh items-center justify-center bg-surface p-6">
        <div className="max-w-md rounded-xl border bg-card p-8 text-center shadow-sm">
          <Lock className="mx-auto mb-3 size-8 text-brand-red" aria-hidden />
          <h1 className="text-xl font-bold">Accès réservé</h1>
          <p className="mt-2 text-sm text-muted-foreground">{state.message}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Connecté·e en tant que <strong className="text-foreground">{me.name}</strong> ({ROLE_LABELS[me.role] ?? me.role}).
          </p>
          {switchable.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {switchable.map((r) => (
                <Button key={r} variant="outline" onClick={() => switchRole(r)}>
                  Ouvrir en tant que {ROLE_LABELS[r]}
                </Button>
              ))}
            </div>
          )}
          <a href={SITE.space} className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> Retour à mon espace
          </a>
        </div>
      </div>
    )

  const { scope } = state.data
  const nav = NAV.filter((n) => !n.needs || scope[n.needs])
  const navEl = (
    <nav className="flex flex-col gap-1" aria-label="Navigation du tableau de bord">
      {nav.map((n) => {
        const active = n.href === '/' ? pathname === '/' : pathname.startsWith(n.href)
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              active ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-brand-red" aria-hidden />}
            <n.icon className="size-4" aria-hidden />
            {n.label}
          </Link>
        )
      })}
    </nav>
  )

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => null)
    // Le site principal est hors du basePath /dashboard : navigation complète voulue.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/')
  }

  return (
    <div className="min-h-dvh bg-surface">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-6 border-r bg-sidebar p-4 lg:flex">
        <Brand />
        {navEl}
        <div className="mt-auto flex flex-col gap-2 text-sm">
          <a href={SITE.space} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Retour à la plateforme
          </a>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-navy/40" aria-label="Fermer le menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col gap-6 bg-sidebar p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} aria-label="Fermer le menu" className="rounded-md p-1 hover:bg-muted">
                <X className="size-5" />
              </button>
            </div>
            {navEl}
            <a href={SITE.space} className="mt-auto inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <ArrowLeft className="size-4" aria-hidden /> Retour à la plateforme
            </a>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur sm:px-6">
          <button className="rounded-md p-1.5 hover:bg-muted lg:hidden" onClick={() => setOpen(true)} aria-label="Ouvrir le menu">
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{scope.label}</p>
            <p className="truncate text-xs text-muted-foreground">
              Périmètre : {ROLE_LABELS[scope.role] ?? scope.role}
              {scope.canManage ? ' · gestion du tableau de bord' : ' · consultation'}
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Année</span>
            <select
              className="h-9 rounded-lg border bg-background px-2 text-sm"
              value={year ?? ''}
              onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Toutes</option>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          {switchable.length > 1 && (
            <label className="flex items-center gap-2 text-sm">
              <span className="sr-only">Espace</span>
              <select className="h-9 max-w-48 rounded-lg border bg-background px-2 text-sm" value={me.role} onChange={(e) => switchRole(e.target.value)}>
                {switchable.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden>
              {me.initials}
            </span>
            <div className="hidden leading-tight md:block">
              <p className="text-sm font-medium">{me.name}</p>
              <button onClick={logout} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                Se déconnecter
              </button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  )
}
