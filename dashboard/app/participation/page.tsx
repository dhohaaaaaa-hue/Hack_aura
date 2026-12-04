'use client'

import { BarList } from '@/components/charts'
import { Card, CardTitle, Kpi, PageHeader } from '@/components/ui'
import { useOverview } from '@/lib/data'
import { num, pct } from '@/lib/format'
import { PHASE_LABELS } from '@/lib/types'

export default function ParticipationPage() {
  const { data } = useOverview()
  const r = data.kpis.registrations
  const live = data.events.filter((e) => e.status === 'validee')
  return (
    <>
      <PageHeader title="Inscriptions et présences" description="Inscriptions, paiements en attente, présences contrôlées à l’accueil et attestations." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Inscriptions" value={num(r.total)} />
        <Kpi label="Confirmées" value={num(r.confirmed)} />
        <Kpi label="Paiement en attente" value={num(r.pendingPayment)} tone={r.pendingPayment ? 'warn' : 'default'} />
        <Kpi label="Présents" value={num(r.present)} sub={`Taux ${pct(r.attendanceRate)} (terminées)`} />
        <Kpi label="Attestations" value={num(r.certificates)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle title="Inscriptions par catégorie" />
          <BarList data={data.charts.registrationsByCategory.map((c) => ({ label: c.label, value: c.count }))} />
        </Card>
        <Card className="overflow-x-auto">
          <CardTitle title="Présences par manifestation validée" />
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">Manifestation</th>
                <th className="pb-2 text-right font-medium">Confirmés</th>
                <th className="pb-2 text-right font-medium">Présents</th>
                <th className="pb-2 text-right font-medium">Taux</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {live.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-2">
                    <span dir="auto">{e.title}</span>
                    <p className="text-xs text-muted-foreground">{PHASE_LABELS[e.phase]}</p>
                  </td>
                  <td className="py-2 text-right tabular-nums">{num(e.confirmed)}</td>
                  <td className="py-2 text-right tabular-nums">{num(e.present)}</td>
                  <td className="py-2 text-right tabular-nums">{e.phase === 'a_venir' ? '—' : pct(e.confirmed ? Math.round((e.present / e.confirmed) * 1000) / 10 : null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  )
}
