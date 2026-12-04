'use client'

import Link from 'next/link'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { SectionCard } from '@/components/shared/page-blocks'
import { EventStatusBadge } from '@/components/shared/status-badge'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { formatDate, formatDateRange } from '@/lib/labels'
import type { ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'

const activityConfig = {
  soumissions: { label: 'Communications soumises', color: 'var(--chart-1)' },
  manifestations: { label: 'Manifestations', color: 'var(--chart-2)' },
} satisfies ChartConfig

export function ActivityChart({ title = 'Activité scientifique – semestre en cours' }: { title?: string }) {
  const { data } = useApi<Array<{ mois: string; manifestations: number; soumissions: number }>>('/dashboard/activity')
  const months = data ?? []
  return (
    <SectionCard
      title={title}
      description={months.length ? `Communications soumises par mois (${months[0].mois.toLowerCase()} – ${months[months.length - 1].mois.toLowerCase()})` : 'Communications soumises par mois'}
    >
      <ChartContainer config={activityConfig} className="h-64 w-full">
        <BarChart data={months} margin={{ left: -16, right: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="mois" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="soumissions" fill="var(--color-soumissions)" radius={[6, 6, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ChartContainer>
    </SectionCard>
  )
}

export function StatusDistribution({ events }: { events: ScientificEvent[] }) {
  const groups = [
    { key: 'validee', label: 'Validées', color: 'var(--chart-1)' },
    { key: 'pending', label: 'En attente', color: 'var(--chart-2)' },
    { key: 'a_corriger', label: 'À corriger', color: 'var(--chart-4)' },
    { key: 'refusee', label: 'Refusées', color: 'var(--chart-3)' },
    { key: 'brouillon', label: 'Brouillons', color: 'var(--chart-5)' },
  ]
  const data = groups.map((g) => ({
    name: g.label,
    value: events.filter((e) =>
      g.key === 'pending' ? ['attente_avis', 'attente_n2', 'attente_n3', 'validee_n2'].includes(e.status) : e.status === g.key,
    ).length,
    color: g.color,
  }))
  const config = Object.fromEntries(groups.map((g) => [g.label, { label: g.label, color: g.color }])) satisfies ChartConfig
  return (
    <SectionCard title="Répartition par statut" description={`${events.length} manifestations`}>
      <div className="flex flex-col items-center gap-4 sm:flex-row">
        <ChartContainer config={config} className="aspect-square h-44">
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} strokeWidth={2}>
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
          </PieChart>
        </ChartContainer>
        <ul className="flex w-full flex-col gap-2 text-sm">
          {data.map((d) => (
            <li key={d.name} className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ background: d.color }} aria-hidden />
              <span className="text-muted-foreground">{d.name}</span>
              <span className="ml-auto font-semibold tabular-nums">{d.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </SectionCard>
  )
}

export function EventsQuickList({ title, events, empty, href = '/espace/manifestations' }: { title: string; events: ScientificEvent[]; empty: string; href?: string }) {
  return (
    <SectionCard
      title={title}
      actions={<Link href={href} className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">Tout voir <ArrowRight className="size-3.5" aria-hidden /></Link>}
    >
      {events.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="-my-3 flex flex-col divide-y">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/espace/manifestations/${e.id}`} className="flex flex-col gap-2 py-3 transition-colors hover:text-primary sm:flex-row sm:items-center sm:justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{e.title}</span>
                  <span className="text-xs text-muted-foreground">{e.type} · {formatDateRange(e.startDate, e.endDate)}</span>
                </span>
                <EventStatusBadge status={e.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

export interface Activity {
  id: string
  icon: LucideIcon
  title: string
  meta: string
  date: string
}

export function RecentActivity({ items }: { items: Activity[] }) {
  return (
    <SectionCard title="Activités récentes" className="min-w-0">
      {items.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Aucune activité récente.</p>}
      <ol className="flex flex-col gap-5">
        {items.map((a, i) => (
          <li key={a.id} className="relative flex gap-3">
            {i < items.length - 1 && <span className="absolute top-9 bottom-[-1.25rem] left-4 w-px bg-border" aria-hidden />}
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <a.icon className="size-4" aria-hidden />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-sm font-medium break-words text-foreground">{a.title}</p>
              <p className="truncate text-xs text-muted-foreground">{a.meta}</p>
              <time className="text-[11px] text-muted-foreground">{/^\d{4}-/.test(a.date) ? formatDate(a.date) : a.date}</time>
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  )
}
