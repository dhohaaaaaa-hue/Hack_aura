'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Empty } from './ui'

/**
 * Séries uniques : une seule teinte (vert de la charte), pas de légende ; le titre de la carte nomme la mesure.
 * Les catégories nominales sont des barres horizontales libellées (lecture directe, sans code couleur).
 */
export function ColumnChart({ data, label }: { data: Array<{ x: string; y: number }>; label: string }) {
  if (!data.length) return <Empty>Aucune donnée dans ce périmètre.</Empty>
  return (
    <div className="h-56" role="img" aria-label={`${label} : ${data.map((d) => `${d.x} ${d.y}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="x" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
          <Tooltip
            cursor={{ fill: 'var(--accent)' }}
            formatter={(v) => [v, label]}
            contentStyle={{ borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}
          />
          <Bar dataKey="y" name={label} fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function BarList({ data, format = String }: { data: Array<{ label: string; value: number; sub?: string }>; format?: (n: number) => string }) {
  if (!data.length) return <Empty>Aucune donnée dans ce périmètre.</Empty>
  const max = Math.max(...data.map((d) => d.value), 1)
  return (
    <ul className="flex flex-col gap-3">
      {data.map((d) => (
        <li key={d.label} title={`${d.label} : ${format(d.value)}${d.sub ? ` (${d.sub})` : ''}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{d.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {format(d.value)}
              {d.sub && <span className="ms-1.5 text-xs font-normal text-muted-foreground">{d.sub}</span>}
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(d.value / max) * 100}%`, minWidth: d.value ? 4 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
