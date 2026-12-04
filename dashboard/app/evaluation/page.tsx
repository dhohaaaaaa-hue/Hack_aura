'use client'

import { BarList } from '@/components/charts'
import { Restricted } from '@/components/restricted'
import { Card, CardTitle, Kpi, PageHeader } from '@/components/ui'
import { useOverview } from '@/lib/data'
import { num, pct } from '@/lib/format'

export default function EvaluationPage() {
  const { data } = useOverview()
  const s = data.kpis.submissions
  if (!s) return <Restricted what="Les soumissions et évaluations" />
  const withSubs = data.events.filter((e) => (e.submissions ?? 0) > 0)
  return (
    <>
      <PageHeader title="Évaluation scientifique" description="Soumissions et avancement des évaluations en double aveugle (aucune identité d’auteur ni d’évaluateur n’est transmise)." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Soumissions" value={num(s.total)} sub={`${num(s.pending)} en cours`} />
        <Kpi label="Acceptées" value={num(s.accepted)} sub={`Taux ${pct(s.acceptanceRate)}`} />
        <Kpi label="Refusées" value={num(s.rejected)} />
        <Kpi label="Évaluations rendues" value={`${num(s.reviewsDone)} / ${num(s.reviewsAssigned)}`} sub={`${pct(s.reviewsAssigned ? Math.round((s.reviewsDone / s.reviewsAssigned) * 1000) / 10 : null)} des affectations`} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle title="Soumissions par statut" />
          <BarList data={(data.charts.submissionsByStatus ?? []).map((c) => ({ label: c.label, value: c.count }))} />
        </Card>
        <Card>
          <CardTitle title="Soumissions par manifestation" hint="Acceptées entre parenthèses" />
          <BarList data={withSubs.map((e) => ({ label: e.title, value: e.submissions ?? 0, sub: `(${num(e.accepted)})` }))} />
        </Card>
      </div>
    </>
  )
}
