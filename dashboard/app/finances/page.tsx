'use client'

import { BarList } from '@/components/charts'
import { Restricted } from '@/components/restricted'
import { Card, CardTitle, Kpi, PageHeader } from '@/components/ui'
import { useOverview } from '@/lib/data'
import { da, num } from '@/lib/format'

export default function FinancesPage() {
  const { data } = useOverview()
  const f = data.kpis.finance
  if (!f) return <Restricted what="Les données financières" />
  const rows = data.events.filter((e) => e.budgetRequested != null)
  return (
    <>
      <PageHeader title="Finances" description="Budgets demandés et alloués, recettes des inscriptions (paiements simulés, aucune donnée de carte conservée)." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Budget demandé" value={da(f.budgetRequested)} />
        <Kpi label="Budget alloué" value={da(f.budgetAllocated)} sub="Manifestations validées" />
        <Kpi label="Recettes encaissées" value={da(f.revenue)} sub={`${num(f.paid)} paiements`} />
        <Kpi label="En attente de paiement" value={da(f.pendingAmount)} tone={f.pendingAmount ? 'warn' : 'default'} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle title="Recettes par manifestation" />
          <BarList data={rows.filter((e) => (e.revenue ?? 0) > 0).map((e) => ({ label: e.title, value: e.revenue ?? 0 }))} format={da} />
        </Card>
        <Card className="overflow-x-auto">
          <CardTitle title="Budgets" />
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">Manifestation</th>
                <th className="pb-2 text-right font-medium">Demandé</th>
                <th className="pb-2 text-right font-medium">Alloué</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-2" dir="auto">
                    {e.title}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">{da(e.budgetRequested)}</td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">{da(e.budgetAllocated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  )
}
