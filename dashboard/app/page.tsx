'use client'

import Link from 'next/link'
import { CalendarCheck2, CalendarRange, Clock, FlaskConical, UserCheck, Users, Wallet } from 'lucide-react'
import { BarList, ColumnChart } from '@/components/charts'
import { Card, CardTitle, Kpi, Meter, PageHeader } from '@/components/ui'
import { useOverview } from '@/lib/data'
import { da, dateFr, days, monthLabel, num, pct } from '@/lib/format'
import { STATUS_LABELS } from '@/lib/types'

export default function OverviewPage() {
  const { data } = useOverview()
  const { kpis, charts, scope, targets } = data
  const period = data.year ? `en ${data.year}` : 'toutes années confondues'

  return (
    <>
      <PageHeader title="Vue d’ensemble" description={`Indicateurs ${period}, calculés par le serveur dans votre périmètre.`} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Manifestations" value={num(kpis.events.total)} sub={`${num(kpis.events.published)} validées · ${num(kpis.events.upcoming)} à venir`} icon={CalendarRange} />
        <Kpi label="Inscriptions confirmées" value={num(kpis.registrations.confirmed)} sub={`${num(kpis.registrations.total)} inscriptions au total`} icon={Users} />
        <Kpi label="Taux de présence" value={pct(kpis.registrations.attendanceRate)} sub="Manifestations terminées" icon={UserCheck} />
        {kpis.submissions ? (
          <Kpi label="Soumissions" value={num(kpis.submissions.total)} sub={`Taux d’acceptation ${pct(kpis.submissions.acceptanceRate)}`} icon={FlaskConical} />
        ) : (
          <Kpi label="Attestations délivrées" value={num(kpis.registrations.certificates)} icon={CalendarCheck2} />
        )}
        {kpis.finance && <Kpi label="Recettes encaissées" value={da(kpis.finance.revenue)} sub={`${num(kpis.finance.paid)} paiements`} icon={Wallet} />}
        {kpis.finance && <Kpi label="Budget alloué" value={da(kpis.finance.budgetAllocated)} sub={`Demandé : ${da(kpis.finance.budgetRequested)}`} icon={Wallet} />}
        {scope.level !== 'attendance' && (
          <>
            <Kpi label="Délai moyen — doyen" value={days(kpis.validation.avgN2Days)} sub="Soumission → décision du doyen" icon={Clock} />
            <Kpi label="Délai moyen — Rectorat" value={days(kpis.validation.avgN3Days)} sub="Décision du doyen → validation du Rectorat" icon={Clock} />
          </>
        )}
      </div>

      {data.pending.length > 0 && (
        <Card className="mt-6 border-brand-red/30">
          <CardTitle title={`${data.pending.length} dossier(s) en attente de votre décision`} hint="La décision se prend dans votre espace, sur la plateforme." />
          <ul className="divide-y">
            {data.pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="font-medium">{p.title}</span>
                <span className="flex items-center gap-3 text-muted-foreground">
                  {p.level} · depuis le {dateFr(p.since)}
                  <a className="font-medium text-primary hover:underline" href="/espace/validations">
                    Décider
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle title="Manifestations par mois" hint="Selon la date de début" />
          <ColumnChart label="Manifestations" data={charts.eventsByMonth.map((m) => ({ x: monthLabel(m.month), y: m.count }))} />
        </Card>
        <Card>
          <CardTitle title="Statut des dossiers" />
          <BarList data={Object.entries(kpis.events.byStatus).filter(([, v]) => v > 0).map(([k, v]) => ({ label: STATUS_LABELS[k] ?? k, value: v }))} />
        </Card>
        <Card>
          <CardTitle title={scope.level === 'university' ? 'Par faculté' : 'Par structure organisatrice'} hint="Manifestations (participants confirmés)" />
          <BarList data={charts.byUnit.map((u) => ({ label: u.name, value: u.events, sub: `${num(u.participants)} part.` }))} />
        </Card>
        <Card>
          <CardTitle title="Par type de manifestation" />
          <BarList data={charts.eventsByType.map((t) => ({ label: t.label, value: t.count }))} />
        </Card>
      </div>

      <Card className="mt-6">
        <CardTitle
          title="Objectifs annuels"
          hint={scope.canManage ? 'Vous pouvez modifier ces objectifs.' : 'Fixés par le Rectorat.'}
          action={
            <Link href="/objectifs" className="text-sm font-medium text-primary hover:underline">
              {scope.canManage ? 'Gérer' : 'Détails'}
            </Link>
          }
        />
        {targets ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Meter label="Manifestations validées" value={kpis.events.published} target={targets.events} format={num} />
            <Meter label="Participants confirmés" value={kpis.registrations.confirmed} target={targets.participants} format={num} />
            {kpis.submissions && <Meter label="Soumissions" value={kpis.submissions.total} target={targets.submissions} format={num} />}
            {kpis.finance && targets.budgetEnvelope != null && <Meter label="Enveloppe budgétaire allouée" value={kpis.finance.budgetAllocated} target={targets.budgetEnvelope} format={da} />}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{data.year ? `Aucun objectif défini pour ${data.year}.` : 'Choisissez une année en haut de la page pour comparer aux objectifs.'}</p>
        )}
      </Card>
    </>
  )
}
