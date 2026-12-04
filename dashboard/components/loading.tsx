import { Loader2 } from 'lucide-react'

export function Loading() {
  return (
    <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement…
    </p>
  )
}

export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <div className="flex items-center justify-end gap-2 p-3 text-sm">
      <button className="rounded-md border px-2.5 py-1 disabled:opacity-40" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Précédent
      </button>
      <span className="text-muted-foreground tabular-nums">
        Page {page} / {pages}
      </span>
      <button className="rounded-md border px-2.5 py-1 disabled:opacity-40" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Suivant
      </button>
    </div>
  )
}
