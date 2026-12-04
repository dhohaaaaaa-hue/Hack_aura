import Link from 'next/link'

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold text-brand-800">
          <span aria-hidden className="grid size-9 place-items-center rounded-lg bg-brand-700 text-sm text-white">
            R6
          </span>
          <span className="leading-tight">
            Manifestations scientifiques
            <span className="block text-xs font-medium text-muted">Université Badji Mokhtar – Annaba</span>
          </span>
        </Link>
        <nav aria-label="Navigation principale" className="flex items-center gap-1 text-sm font-medium">
          <Link href="/" className="hidden rounded-lg px-3 py-2 text-ink hover:bg-surface sm:inline-block">
            Événements
          </Link>
          <Link href="/verification" className="hidden rounded-lg px-3 py-2 text-ink hover:bg-surface sm:inline-block">
            Vérifier un document
          </Link>
          <Link href="/espace" className="rounded-lg bg-brand-700 px-3 py-2 text-white hover:bg-brand-800">
            Mon espace
          </Link>
        </nav>
      </div>
    </header>
  )
}
