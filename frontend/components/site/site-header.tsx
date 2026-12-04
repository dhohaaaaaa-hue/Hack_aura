'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Globe, LayoutDashboard, Menu } from 'lucide-react'
import { BrandLockup } from '@/components/brand/logo'
import { buttonVariants } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useApp } from '@/lib/store'
import { locales } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const links = [
  { href: '/', label: 'Accueil' },
  { href: '/manifestations', label: 'Manifestations' },
  { href: '/#fonctionnement', label: 'Fonctionnement' },
  { href: '/#laboratoires', label: 'Laboratoires' },
  { href: '/verification', label: 'Vérifier une attestation' },
]

export function SiteHeader() {
  const pathname = usePathname()
  const { user } = useApp()

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="hidden border-b bg-surface md:block">
        <div className="mx-auto flex h-8 max-w-7xl items-center justify-between px-6 text-xs text-muted-foreground">
          <span>Vice-Rectorat chargé de la Post-Graduation et de la Recherche Scientifique</span>
          <div className="flex items-center gap-3" aria-label="Langues">
            <Globe className="size-3.5" aria-hidden />
            {locales.map((l) => (
              <span
                key={l.code}
                lang={l.code}
                className={cn(l.available ? 'font-semibold text-foreground' : 'opacity-60')}
                title={l.available ? undefined : 'Bientôt disponible'}
              >
                {l.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 md:h-20 md:px-6">
        <BrandLockup />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Navigation principale">
          {links.map((l) => {
            const active = l.href === '/' ? pathname === '/' : pathname.startsWith(l.href.replace('/#', '/x'))
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  'rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted hover:text-foreground',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {l.label}
              </Link>
            )
          })}
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <Link href="/espace" className={cn(buttonVariants(), 'h-10 px-4')}>
              <LayoutDashboard aria-hidden />
              Mon espace
            </Link>
          ) : (
            <>
              <Link href="/inscription" className={cn(buttonVariants({ variant: 'ghost' }), 'hidden h-10 px-4 sm:inline-flex')}>
                Créer un compte
              </Link>
              <Link href="/connexion" className={cn(buttonVariants(), 'h-10 px-4')}>
                Se connecter
              </Link>
            </>
          )}
          <Sheet>
            <SheetTrigger
              className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-10 lg:hidden')}
              aria-label="Ouvrir le menu"
            >
              <Menu />
            </SheetTrigger>
            <SheetContent side="right" className="w-80">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label="Navigation mobile">
                {links.map((l) => (
                  <Link key={l.href} href={l.href} className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted">
                    {l.label}
                  </Link>
                ))}
                <Link href="/inscription" className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted">
                  Créer un compte
                </Link>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
