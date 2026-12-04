'use client'

import { LogOut, Menu, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { visibleNav } from '@/components/nav'
import { cx, Spinner } from '@/components/ui'
import { SessionProvider, useSession } from '@/lib/session'

function Shell({ children }: { children: React.ReactNode }) {
  const { me, loading, logout } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!loading && !me) router.replace(`/connexion?next=${encodeURIComponent(pathname + window.location.search)}`)
  }, [loading, me, pathname, router])

  if (loading || !me) return <Spinner />
  const items = visibleNav(me)
  const isActive = (href: string) => (href === '/espace' ? pathname === href : pathname.startsWith(href))

  const nav = (
    <nav aria-label="Menu de l’espace" className="flex flex-col gap-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          onClick={() => setOpen(false)}
          aria-current={isActive(i.href) ? 'page' : undefined}
          className={cx('rounded-lg px-3 py-2 text-sm font-medium', isActive(i.href) ? 'bg-brand-700 text-white' : 'text-ink hover:bg-surface')}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  )

  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button type="button" className="rounded-lg p-2 hover:bg-surface lg:hidden" aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <Link href="/" className="flex items-center gap-2 font-bold text-brand-800">
              <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand-700 text-xs text-white">
                R6
              </span>
              <span className="hidden sm:inline">Manifestations scientifiques</span>
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right text-sm leading-tight">
              <p className="font-semibold">
                {me.firstName} {me.lastName}
              </p>
              <p className="text-xs text-muted">{me.profileLabel}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout()
                router.replace('/connexion')
              }}
              className="rounded-lg p-2 text-muted hover:bg-surface hover:text-ink"
              aria-label="Se déconnecter"
              title="Se déconnecter"
            >
              <LogOut className="size-5" />
            </button>
          </div>
        </div>
        {open && <div className="border-t border-line p-3 lg:hidden">{nav}</div>}
      </header>
      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6">
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className="sticky top-20 rounded-xl border border-line bg-white p-3">{nav}</div>
        </aside>
        <main id="contenu" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  )
}

export default function EspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <Shell>{children}</Shell>
    </SessionProvider>
  )
}
