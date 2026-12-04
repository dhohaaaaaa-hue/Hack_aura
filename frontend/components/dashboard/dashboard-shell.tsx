'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { Bell, ChevronRight, LogOut, Menu, Repeat, UserRound } from 'lucide-react'
import { BrandLockup, UniversityLogo } from '@/components/brand/logo'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { errorMessage } from '@/lib/api'
import { DEMO_PASSWORD, demoAccounts } from '@/lib/demo-accounts'
import { roleDescriptions, roleLabels, roleNavigation } from '@/lib/roles'
import { useApp } from '@/lib/store'
import type { Role } from '@/lib/types'
import { cn } from '@/lib/utils'

const segmentLabels: Record<string, string> = {
  espace: 'Mon espace',
  manifestations: 'Manifestations',
  nouvelle: 'Nouvelle',
  modifier: 'Modifier',
  validations: 'Validations',
  soumissions: 'Soumissions',
  evaluations: 'Évaluations',
  comite: 'Comité scientifique',
  inscriptions: 'Inscriptions',
  paiements: 'Paiements',
  badge: 'Badge',
  attestations: 'Attestations',
  presence: 'Contrôle de présence',
  participants: 'Participants',
  hebergement: 'Hébergement',
  archives: 'Actes & archives',
  recu: 'Reçu',
}

function SidebarNav({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const pathname = usePathname()
  const groups = roleNavigation[role]
  const allHrefs = groups.flatMap((g) => g.items.map((i) => i.href))
  const activeHref = allHrefs
    .filter((h) => pathname === h || (h !== '/espace' && pathname.startsWith(h + '/')))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <nav className="flex flex-col gap-6" aria-label="Navigation de l’espace">
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{g.title}</p>
          {g.items.map((item) => {
            const active = item.href === activeHref
            // Application séparée (/dashboard) : lien HTML classique, chargement complet.
            const Comp = item.external ? 'a' : Link
            return (
              <Comp
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-brand-red" aria-hidden />}
                <item.icon className="size-4 shrink-0" aria-hidden />
                <span className="flex-1">{item.label}</span>
                {item.future && (
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">Bientôt</span>
                )}
              </Comp>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

function Breadcrumbs() {
  const pathname = usePathname()
  const parts = pathname.split('/').filter(Boolean)
  return (
    <nav aria-label="Fil d’Ariane" className="hidden min-w-0 items-center gap-1 text-sm md:flex">
      {parts.map((p, i) => {
        const href = '/' + parts.slice(0, i + 1).join('/')
        const label = segmentLabels[p] ?? (p.length > 12 ? 'Détail' : p.toUpperCase())
        const last = i === parts.length - 1
        return (
          <span key={href} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
            {last ? (
              <span className="truncate font-medium text-foreground" aria-current="page">{label}</span>
            ) : (
              <Link href={href} className="truncate text-muted-foreground hover:text-foreground">{label}</Link>
            )}
          </span>
        )
      })}
    </nav>
  )
}

function Notifications() {
  const { notifications, markAllRead, markRead } = useApp()
  const router = useRouter()
  const unread = notifications.filter((n) => !n.read).length
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative size-9')}
      >
        <span className="sr-only">Notifications</span>
        <Bell className="size-4.5" aria-hidden />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-brand-red text-[10px] font-bold text-brand-red-foreground">
            {unread}
            <span className="sr-only"> non lues</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between">
            Notifications
            {unread > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="text-xs font-medium text-primary hover:underline">
                Tout marquer comme lu
              </button>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {notifications.slice(0, 6).map((n) => (
          <DropdownMenuItem
            key={n.id}
            onClick={() => {
              if (!n.read) void markRead(n.id)
              if (n.href) router.push(n.href)
            }}
            className="flex items-start gap-3 py-2.5"
          >
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-border' : 'bg-primary')} aria-hidden />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">{n.title}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{n.body}</span>
              <span className="text-[11px] text-muted-foreground">{n.date}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function UserMenu() {
  const { user, logout, switchRole } = useApp()
  const router = useRouter()
  if (!user) return null
  const otherRoles = (user.roles ?? []).filter((r) => r !== user.role)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-lg p-1 pr-2 transition-colors hover:bg-muted">
        <span className="sr-only">Menu du profil :</span>
        <Avatar className="size-8" aria-hidden>
          <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{user.initials}</AvatarFallback>
        </Avatar>
        <span className="sr-only flex-col text-left leading-tight sm:not-sr-only sm:flex">
          <span className="text-sm font-medium text-foreground">{user.name}</span>
          <span className="text-xs text-muted-foreground">{roleLabels[user.role]}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col">
            <span className="text-sm text-foreground">{user.name}</span>
            <span className="text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push('/espace/profil')}>
          <UserRound aria-hidden />
          Mon profil
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {otherRoles.length > 0 && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center gap-2 text-xs text-muted-foreground">
                <Repeat className="size-3.5" aria-hidden />
                Changer d’espace
              </DropdownMenuLabel>
              {otherRoles.map((r) => (
                <DropdownMenuItem
                  key={r}
                  onClick={() =>
                    switchRole(r)
                      .then(() => router.push('/espace'))
                      .catch((err) => toast.error(errorMessage(err)))
                  }
                  className="text-sm"
                >
                  {roleLabels[r]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem variant="destructive" onClick={() => { void logout().finally(() => router.push('/connexion')) }}>
          <LogOut aria-hidden />
          Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function LoginGate() {
  const { login } = useApp()
  const [pending, setPending] = useState<string | null>(null)
  async function quickLogin(email: string) {
    setPending(email)
    try {
      await login(email, DEMO_PASSWORD)
    } catch (err) {
      toast.error(errorMessage(err, 'Connexion impossible.'))
    } finally {
      setPending(null)
    }
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-4 py-12">
      <div className="flex w-full max-w-3xl flex-col gap-8 rounded-2xl border bg-card p-6 shadow-sm md:p-10">
        <div className="flex flex-col items-start gap-4">
          <UniversityLogo height={64} />
          <div>
            <h1 className="text-2xl font-bold">Accès réservé</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Connectez-vous pour accéder à votre espace.
            </p>
          </div>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {demoAccounts.map((a) => (
            <li key={a.identifier}>
              <button
                type="button"
                disabled={!!pending}
                onClick={() => quickLogin(a.identifier)}
                className="flex h-full w-full flex-col items-start gap-1 rounded-xl border bg-background p-4 text-left transition-colors hover:border-primary hover:bg-accent disabled:opacity-60"
              >
                <span className="text-sm font-semibold text-foreground">{a.label}</span>
                <span className="text-xs leading-relaxed text-muted-foreground">{pending === a.identifier ? 'Connexion…' : `${a.name} · ${roleDescriptions[a.role]}`}</span>
              </button>
            </li>
          ))}
        </ul>
        <Link href="/connexion" className={cn(buttonVariants({ variant: 'outline' }), 'h-10 w-fit px-4')}>
          Aller à la page de connexion
        </Link>
      </div>
    </main>
  )
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, ready } = useApp()

  if (!ready)
    return (
      <div className="flex min-h-dvh">
        <div className="hidden w-64 border-r p-4 lg:block"><Skeleton className="h-12 w-full" /></div>
        <div className="flex flex-1 flex-col gap-4 p-8">
          <Skeleton className="h-8 w-64" />
          <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
          <Skeleton className="h-72" />
        </div>
      </div>
    )

  if (!user) return <LoginGate />

  return (
    <div className="flex min-h-dvh bg-surface">
      <aside className="sticky top-0 hidden h-dvh w-68 shrink-0 flex-col border-r bg-sidebar lg:flex">
        <div className="flex h-20 items-center border-b px-5">
          <BrandLockup compact />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-6">
          <SidebarNav role={user.role} />
        </div>
        <div className="border-t p-4">
          <div className="rounded-lg bg-surface p-3">
            <p className="text-xs text-muted-foreground">Connecté en tant que</p>
            <p className="text-sm font-semibold text-foreground">{roleLabels[user.role]}</p>
            <p className="text-xs text-muted-foreground">{user.affiliation}</p>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur md:px-8">
          <Sheet>
            <SheetTrigger className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-9 lg:hidden')} aria-label="Ouvrir la navigation">
              <Menu />
            </SheetTrigger>
            <SheetContent side="left" className="w-72">
              <SheetHeader>
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <BrandLockup compact />
              </SheetHeader>
              <div className="overflow-y-auto px-3 pb-6">
                <SidebarNav role={user.role} />
              </div>
            </SheetContent>
          </Sheet>
          <Breadcrumbs />
          <div className="ml-auto flex items-center gap-1">
            <Link href="/" className={cn(buttonVariants({ variant: 'ghost' }), 'hidden h-9 px-3 text-muted-foreground md:inline-flex')}>
              Site public
            </Link>
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  )
}

