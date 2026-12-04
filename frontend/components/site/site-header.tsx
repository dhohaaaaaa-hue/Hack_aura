'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Globe, LayoutDashboard, Menu } from 'lucide-react'
import { BrandLockup } from '@/components/brand/logo'
import { buttonVariants } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useLocale } from '@/components/i18n/locale-provider'
import { useApp } from '@/lib/store'
import { isTranslatedPath, locales } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function SiteHeader() {
  const pathname = usePathname()
  const { user } = useApp()
  const { t, locale, setLocale } = useLocale()
  const translated = isTranslatedPath(pathname)
  const links = [
    { href: '/', label: t.header.nav.home },
    { href: '/manifestations', label: t.header.nav.events },
    { href: '/#fonctionnement', label: t.header.nav.how },
    { href: '/#laboratoires', label: t.header.nav.labs },
    { href: '/verification', label: t.header.nav.verify },
  ]
  const switcher = (
    <div className="flex items-center gap-3" role="group" aria-label={t.common.languages}>
      <Globe className="size-3.5" aria-hidden />
      {locales.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          onClick={() => setLocale(l.code)}
          aria-pressed={locale === l.code}
          disabled={!translated && l.code !== 'fr'}
          title={!translated && l.code !== 'fr' ? t.common.staffOnlyFr : undefined}
          className={cn('transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50', locale === l.code ? 'font-semibold text-foreground' : 'text-muted-foreground')}
        >
          {l.label}
        </button>
      ))}
    </div>
  )

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="hidden border-b bg-surface md:block">
        <div className="mx-auto flex h-8 max-w-7xl items-center justify-between px-6 text-xs text-muted-foreground">
          <span>{t.header.vrpg}</span>
          {switcher}
        </div>
      </div>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 md:h-20 md:px-6">
        <BrandLockup />
        <nav className="hidden items-center gap-1 lg:flex" aria-label={t.header.mainNav}>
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
              {t.common.mySpace}
            </Link>
          ) : (
            <>
              <Link href="/inscription" className={cn(buttonVariants({ variant: 'ghost' }), 'hidden h-10 px-4 sm:inline-flex')}>
                {t.common.createAccount}
              </Link>
              <Link href="/connexion" className={cn(buttonVariants(), 'h-10 px-4')}>
                {t.common.signIn}
              </Link>
            </>
          )}
          <Sheet>
            <SheetTrigger
              className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-10 lg:hidden')}
              aria-label={t.common.openMenu}
            >
              <Menu />
            </SheetTrigger>
            <SheetContent side={locale === 'ar' ? 'left' : 'right'} className="w-80">
              <SheetHeader>
                <SheetTitle>{t.common.menu}</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label={t.header.mobileNav}>
                {links.map((l) => (
                  <Link key={l.href} href={l.href} className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted">
                    {l.label}
                  </Link>
                ))}
                <Link href="/inscription" className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted">
                  {t.common.createAccount}
                </Link>
              </nav>
              <div className="mt-4 border-t px-7 pt-4 text-sm">{switcher}</div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
