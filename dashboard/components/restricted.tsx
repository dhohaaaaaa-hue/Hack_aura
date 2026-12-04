import { Lock } from 'lucide-react'

export function Restricted({ what }: { what: string }) {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-xl border bg-card p-8 text-center">
      <Lock className="mx-auto mb-3 size-7 text-brand-red" aria-hidden />
      <p className="font-semibold">{what} ne font pas partie de votre périmètre.</p>
      <p className="mt-1 text-sm text-muted-foreground">Le serveur ne transmet pas ces données pour votre rôle.</p>
    </div>
  )
}
