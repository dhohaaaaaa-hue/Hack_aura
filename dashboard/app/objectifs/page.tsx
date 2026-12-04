'use client'

import { useEffect, useState } from 'react'
import { Lock, Save } from 'lucide-react'
import { Button, Card, CardTitle, Meter, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { useDashboard, useOverview } from '@/lib/data'
import { da, dateFr, num } from '@/lib/format'
import type { Overview, Targets } from '@/lib/types'

const thisYear = new Date().getFullYear()

export default function TargetsPage() {
  const { data } = useOverview()
  const { reload } = useDashboard()
  const { scope } = data
  const [year, setYear] = useState(data.year ?? thisYear)
  const [targets, setTargets] = useState<Targets | null>(null)
  const [actual, setActual] = useState<Overview | null>(null)
  const [form, setForm] = useState({ events: '', participants: '', submissions: '', budgetEnvelope: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let off = false
    Promise.all([api<Targets>(`/dashboard/targets/${year}`), api<Overview>(`/dashboard/overview?year=${year}`)])
      .then(([t, o]) => {
        if (off) return
        setTargets(t)
        setActual(o)
        setForm({ events: String(t.events), participants: String(t.participants), submissions: String(t.submissions), budgetEnvelope: String(t.budgetEnvelope ?? 0) })
      })
      .catch((e) => !off && setMsg({ ok: false, text: (e as Error).message }))
    return () => {
      off = true
    }
  }, [year])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    try {
      const body = { events: Number(form.events), participants: Number(form.participants), submissions: Number(form.submissions), budgetEnvelope: Number(form.budgetEnvelope) }
      const t = await api<Targets>(`/dashboard/targets/${year}`, { method: 'PUT', body })
      setTargets(t)
      setMsg({ ok: true, text: `Objectifs ${year} enregistrés.` })
      reload()
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const k = actual?.kpis
  const field = (name: keyof typeof form, label: string, step = 1) => (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <input
        type="number"
        min={0}
        step={step}
        required
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        className="h-9 rounded-lg border bg-background px-3 tabular-nums"
      />
    </label>
  )

  return (
    <>
      <PageHeader
        title="Objectifs annuels"
        description="Fixés par le Rectorat pour l’université ; chaque périmètre les consulte et suit sa contribution."
        action={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Année des objectifs</span>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-9 rounded-lg border bg-background px-2">
              {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle title={`Avancement ${year}`} hint={`Réalisé dans votre périmètre : ${scope.label}`} />
          {targets && k ? (
            <div className="flex flex-col gap-4">
              <Meter label="Manifestations validées" value={k.events.published} target={targets.events} format={num} />
              <Meter label="Participants confirmés" value={k.registrations.confirmed} target={targets.participants} format={num} />
              {k.submissions && <Meter label="Soumissions" value={k.submissions.total} target={targets.submissions} format={num} />}
              {k.finance && targets.budgetEnvelope != null && <Meter label="Enveloppe budgétaire allouée" value={k.finance.budgetAllocated} target={targets.budgetEnvelope} format={da} />}
              {targets.updatedAt && <p className="text-xs text-muted-foreground">Dernière mise à jour le {dateFr(targets.updatedAt)}</p>}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          )}
        </Card>
        <Card>
          <CardTitle title="Définir les objectifs" hint="Réservé au Rectorat (N3) et à l’administrateur ; chaque modification est journalisée." />
          {scope.canManage ? (
            <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              {field('events', 'Manifestations')}
              {field('participants', 'Participants')}
              {field('submissions', 'Soumissions')}
              {field('budgetEnvelope', 'Enveloppe budgétaire (DA)', 1000)}
              <div className="flex items-center gap-3 sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  <Save className="size-4" aria-hidden /> Enregistrer
                </Button>
                {msg && (
                  <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-sm text-primary' : 'text-sm text-brand-red'}>
                    {msg.text}
                  </p>
                )}
              </div>
            </form>
          ) : (
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden /> Consultation seule : seuls le Rectorat et l’administrateur gèrent le tableau de bord.
            </p>
          )}
        </Card>
      </div>
    </>
  )
}
