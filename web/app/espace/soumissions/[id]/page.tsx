'use client'

import { Download, FileText } from 'lucide-react'
import { useParams, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { FinalVersion } from '@/components/review/final-version'
import { ReviewCard } from '@/components/review/review-cards'
import { Alert, Badge, Button, Card, PageTitle, Spinner, Timeline } from '@/components/ui'
import { api, date, download, errorText } from '@/lib/api'
import { downloadSigned } from '@/lib/files'
import { SUB_STATUS, type SubmissionDto } from '@/lib/submissions'

function SubmissionPage() {
  const { id } = useParams<{ id: string }>()
  const received = useSearchParams().get('recu')
  const [s, setS] = useState<SubmissionDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    api<SubmissionDto>(`/submissions/${id}`).then(setS, (e) => setError(errorText(e)))
  }, [id])
  if (error) return <Alert tone="error">{error}</Alert>
  if (!s) return <Spinner />
  const decided = ['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(s.status!)
  const p = s.reviewProgress ?? { assigned: 0, done: 0 }
  return (
    <>
      <PageTitle
        title={s.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-brand-700">{s.number}</span>
            <Badge tone={SUB_STATUS[s.status!].tone}>{SUB_STATUS[s.status!].label}</Badge>
            <span>{s.event.title}</span>
          </span>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => downloadSigned(`/submissions/${s.id}/file-url`, `${s.number}.pdf`).catch((e) => setError(errorText(e)))}>
              <FileText className="size-4" aria-hidden /> Mon manuscrit
            </Button>
            {decided && (
              <Button onClick={() => download(`/submissions/${s.id}/report`, `rapport-${s.number}.pdf`).catch((e) => setError(errorText(e)))}>
                <Download className="size-4" aria-hidden /> Rapport d’évaluation (PDF)
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-4">
        {received && (
          <Alert tone="success">
            Accusé de réception : votre soumission est enregistrée sous le numéro <strong>{s.number}</strong> le {date(s.createdAt, true)}. Un e-mail de confirmation vous a été envoyé.
          </Alert>
        )}
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="flex flex-col gap-4">
            {s.status === 'ACCEPTED' && <FinalVersion id={s.id} final={s.final} onDone={() => api<SubmissionDto>(`/submissions/${id}`).then(setS)} />}
            {decided && (
              <Card title={`Décision : ${SUB_STATUS[s.status!].label}`} description={`Rendue le ${date(s.decidedAt, true)}`}>
                {s.decisionNote && <p className="mb-3 text-sm">{s.decisionNote}</p>}
                <div className="grid gap-3">
                  {s.reviews!.map((r) => (
                    <ReviewCard key={r.label} r={r} />
                  ))}
                </div>
                <p className="mt-3 text-xs text-muted">Évaluation en double aveugle : l’identité des évaluateurs n’est pas communiquée.</p>
              </Card>
            )}
            <Card title="Résumé">
              <p className="text-sm whitespace-pre-line">{s.abstract}</p>
              <p className="mt-3 text-sm text-muted">Thème : {s.theme}</p>
              <p className="mt-1 text-sm text-muted">Mots-clés : {s.keywords.join(', ')}</p>
            </Card>
            <Card title="Auteurs">
              <ul className="grid gap-1 text-sm">
                {s.authors!.map((a) => (
                  <li key={a.email}>
                    <strong>{a.fullName}</strong> — {a.affiliation}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <Card title="Suivi">
            <Timeline
              steps={[
                { label: `Soumise — n° ${s.number}`, state: 'done', at: date(s.createdAt, true) },
                { label: `Évaluation (${p.done}/${p.assigned} rendues)`, state: decided ? 'done' : p.assigned ? 'current' : 'todo' },
                { label: decided ? `Décision : ${SUB_STATUS[s.status!].label}` : 'Décision du comité', state: decided ? (s.status === 'REJECTED' ? 'rejected' : 'done') : 'todo', at: decided ? date(s.decidedAt, true) : null },
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <SubmissionPage />
    </Suspense>
  )
}
