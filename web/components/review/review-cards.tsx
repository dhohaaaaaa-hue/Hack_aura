import { Badge } from '@/components/ui'
import { SUB_STATUS, type Review } from '@/lib/submissions'

export function ReviewCard({ r, showIdentity = false }: { r: Review; showIdentity?: boolean }) {
  return (
    <article className="rounded-xl border border-line p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {r.label}
          {showIdentity && r.evaluator && <span className="font-normal text-muted"> · {r.evaluator} ({r.evaluatorInstitution})</span>}
        </h3>
        <div className="flex items-center gap-2">
          {r.late && <Badge tone="red">En retard</Badge>}
          {r.recommendation && <Badge tone={SUB_STATUS[r.recommendation].tone}>{SUB_STATUS[r.recommendation].label}</Badge>}
          {r.total !== null ? <span className="text-lg font-bold">{r.total.toFixed(2)} / 20</span> : <Badge>En attente</Badge>}
        </div>
      </header>
      {r.scores.length > 0 && (
        <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {r.scores.map((s) => (
            <li key={s.criterion} className="flex justify-between gap-2 rounded bg-surface px-2 py-1">
              <span>
                {s.criterion} <span className="text-muted">({s.weight} %)</span>
              </span>
              <span className="font-semibold">{s.value ?? '—'} / 5</span>
            </li>
          ))}
        </ul>
      )}
      {r.commentToAuthors && <p className="mt-3 text-sm whitespace-pre-line">{r.commentToAuthors}</p>}
      {showIdentity && r.commentToCommittee && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <strong>Confidentiel (comité) :</strong> {r.commentToCommittee}
        </p>
      )}
    </article>
  )
}
