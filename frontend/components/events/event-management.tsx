'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Award, Download, FileSpreadsheet, FileText, Loader2, Megaphone, Plus, ScanLine, Trash2, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { SectionCard } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { Button, buttonVariants } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { apiFetch, downloadFile, errorMessage } from '@/lib/api'
import { formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { EvaluationCriterion, ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'

interface CommitteeMember {
  id: string
  userId: string
  name: string
  email: string
  institution: string
  role: 'president' | 'membre'
  isExternal: boolean
  isEvaluator: boolean
  maxLoad: number | null
  load: number
}

interface RegistrationStats {
  total: number
  pendingPayment: number
  confirmed: number
  paidCount?: number
  revenue?: number
  present?: number
  byCategory?: Record<string, number>
  [key: string]: unknown
}

/** Gestion d'une manifestation : comité scientifique, appel à communications, critères, participants et documents. */
export function EventManagement({ event, onChange }: { event: ScientificEvent; onChange: () => void }) {
  const perms = event.permissions ?? {}
  return (
    <>
      {perms.canManageCommittee && (
        <div className="grid gap-6 xl:grid-cols-2">
          <CommitteeSection event={event} />
          <CfpSection event={event} onChange={onChange} />
        </div>
      )}
      {perms.canManageCommittee && <CriteriaSection event={event} onChange={onChange} />}
      {perms.canManageAttendance && <ParticipantsSection event={event} />}
    </>
  )
}

function CommitteeSection({ event }: { event: ScientificEvent }) {
  const { data, reload, loading } = useApi<CommitteeMember[]>(`/events/${event.id}/committee`)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ email: '', firstName: '', lastName: '', institution: '', role: 'membre', isExternal: false })
  const members = data ?? []
  const externals = members.filter((m) => m.isExternal).length

  async function add(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/events/${event.id}/committee`, {
        body: {
          email: form.email.trim(),
          firstName: form.firstName.trim() || undefined,
          lastName: form.lastName.trim() || undefined,
          institution: form.institution.trim() || undefined,
          role: form.role,
          isExternal: form.isExternal || undefined,
        },
      })
      toast.success('Membre ajouté au comité', { description: 'Une notification (et une invitation pour un nouveau compte) a été envoyée.' })
      setForm({ email: '', firstName: '', lastName: '', institution: '', role: 'membre', isExternal: false })
      setAdding(false)
      await reload()
    } catch (err) {
      toast.error('Ajout impossible', { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  async function remove(m: CommitteeMember) {
    try {
      await apiFetch(`/events/${event.id}/committee/${m.id}`, { method: 'DELETE' })
      toast.success(`${m.name} retiré(e) du comité`)
      await reload()
    } catch (err) {
      toast.error('Retrait impossible', { description: errorMessage(err) })
    }
  }

  return (
    <SectionCard
      title="Comité scientifique"
      description={`${members.length} membre${members.length > 1 ? 's' : ''} dont ${externals} externe${externals > 1 ? 's' : ''} · les évaluateurs sont choisis parmi ces membres`}
      actions={
        <Button variant="outline" size="sm" onClick={() => setAdding((a) => !a)}>
          <UserPlus aria-hidden />
          Ajouter
        </Button>
      }
    >
      {adding && (
        <form onSubmit={add} className="mb-5 grid gap-3 rounded-lg border bg-surface p-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="cm-email">Adresse e-mail</Label>
            <Input id="cm-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-9" />
            <p className="text-xs text-muted-foreground">Pour une personne sans compte, renseignez aussi nom, prénom et établissement : un compte est créé et une invitation envoyée.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cm-first">Prénom</Label>
            <Input id="cm-first" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="h-9" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cm-last">Nom</Label>
            <Input id="cm-last" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="h-9" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cm-inst">Établissement</Label>
            <Input id="cm-inst" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} className="h-9" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cm-role">Rôle</Label>
            <SimpleSelect
              id="cm-role"
              value={form.role}
              onChange={(v) => setForm({ ...form, role: v || 'membre' })}
              className="h-9"
              options={[
                { value: 'membre', label: 'Membre évaluateur' },
                { value: 'president', label: 'Président(e)' },
              ]}
            />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Checkbox checked={form.isExternal} onCheckedChange={(v) => setForm({ ...form, isExternal: !!v })} />
            Membre externe à l’université
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAdding(false)}>Annuler</Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
              Ajouter au comité
            </Button>
          </div>
        </form>
      )}
      {loading && !data ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : members.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun membre pour l’instant.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5 text-sm">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">
                  {m.name}
                  {m.role === 'president' && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">Président(e)</span>}
                  {m.isExternal && <span className="ml-2 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">Externe</span>}
                </span>
                <span className="truncate text-xs text-muted-foreground">{m.institution} · {m.load} évaluation{m.load > 1 ? 's' : ''} assignée{m.load > 1 ? 's' : ''}</span>
              </div>
              <Button variant="ghost" size="icon" aria-label={`Retirer ${m.name}`} onClick={() => remove(m)}>
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

function CfpSection({ event, onChange }: { event: ScientificEvent; onChange: () => void }) {
  const cfp = event.cfp
  const [form, setForm] = useState({
    published: cfp?.published ?? false,
    openAt: cfp?.openAt ?? '',
    deadline: cfp?.deadline ?? event.submissionDeadline ?? '',
    reviewDeadline: event.reviewDeadline ?? '',
    notificationDate: event.notificationDate ?? '',
    maxFileSizeMb: String(cfp?.maxFileSizeMb ?? 10),
    reviewersPerSubmission: String(cfp?.reviewersPerSubmission ?? 2),
    instructions: cfp?.instructions ?? '',
  })
  const [busy, setBusy] = useState(false)
  const approved = event.status === 'validee'

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/events/${event.id}/cfp`, {
        method: 'PUT',
        body: {
          ...form,
          published: approved && form.published,
          maxFileSizeMb: Number(form.maxFileSizeMb),
          reviewersPerSubmission: Number(form.reviewersPerSubmission),
          acceptedFormats: ['application/pdf'],
        },
      })
      toast.success(form.published && approved ? 'Appel à communications publié' : 'Appel à communications enregistré')
      onChange()
    } catch (err) {
      toast.error('Enregistrement impossible', { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof typeof form, label: string, type = 'date') => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`cfp-${key}`}>{label}</Label>
      <Input id={`cfp-${key}`} type={type} value={form[key] as string} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="h-9" />
    </div>
  )

  return (
    <SectionCard
      title="Appel à communications"
      description={cfp?.isOpen ? 'Soumissions ouvertes sur la page publique.' : approved ? 'Configurez puis publiez l’appel.' : 'Publication possible après la validation N3.'}
      actions={<Megaphone className="size-5 text-muted-foreground" aria-hidden />}
    >
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 rounded-lg border bg-surface px-3 py-2 text-sm sm:col-span-2">
          <span className="font-medium">Publier l’appel (formulaire de soumission en ligne)</span>
          <Switch checked={form.published} disabled={!approved} onCheckedChange={(v) => setForm({ ...form, published: !!v })} aria-label="Publier l’appel" />
        </label>
        {field('openAt', 'Ouverture des soumissions')}
        {field('deadline', 'Date limite de soumission')}
        {field('reviewDeadline', 'Date limite des évaluations')}
        {field('notificationDate', 'Notification aux auteurs')}
        {field('maxFileSizeMb', 'Taille maximale du PDF (Mo)', 'number')}
        {field('reviewersPerSubmission', 'Évaluateurs par soumission', 'number')}
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="cfp-instructions">Consignes aux auteurs</Label>
          <Textarea id="cfp-instructions" rows={3} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
        </div>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" size="sm" disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Enregistrer
          </Button>
        </div>
      </form>
    </SectionCard>
  )
}

function CriteriaSection({ event, onChange }: { event: ScientificEvent; onChange: () => void }) {
  const [rows, setRows] = useState<EvaluationCriterion[]>(event.criteria ?? [])
  const [busy, setBusy] = useState(false)
  // Resynchronisation quand le dossier est rechargé (motif « valeur précédente », sans effet).
  const [source, setSource] = useState(event.criteria)
  if (source !== event.criteria) {
    setSource(event.criteria)
    setRows(event.criteria ?? [])
  }
  const total = rows.reduce((s, c) => s + (Number(c.weight) || 0), 0)

  async function save() {
    setBusy(true)
    try {
      const criteria = rows.map((c, i) => ({
        key: c.key || slugKey(c.label, i),
        label: c.label,
        weight: Number(c.weight),
        maxScore: Number(c.maxScore) || 5,
      }))
      await apiFetch(`/events/${event.id}/criteria`, { method: 'PUT', body: { criteria } })
      toast.success('Grille d’évaluation enregistrée')
      onChange()
    } catch (err) {
      toast.error('Grille refusée', { description: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard
      title="Grille d’évaluation"
      description="Critères pondérés utilisés par les évaluateurs ; la note globale sur 20 est calculée par le serveur."
      actions={
        <div className="flex items-center gap-2">
          <span className={cn('text-sm tabular-nums', Math.abs(total - 100) > 0.01 ? 'text-destructive' : 'text-muted-foreground')}>Total : {total} %</span>
          <Button variant="outline" size="sm" onClick={() => setRows([...rows, { key: '', label: '', weight: 0, maxScore: 5 }])}>
            <Plus aria-hidden />
            Critère
          </Button>
          <Button size="sm" disabled={busy} onClick={save}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Enregistrer
          </Button>
        </div>
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Critère</TableHead>
            <TableHead className="w-32">Poids (%)</TableHead>
            <TableHead className="w-32">Note max.</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c, i) => (
            <TableRow key={i}>
              <TableCell>
                <Input aria-label="Libellé du critère" value={c.label} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} className="h-9" />
              </TableCell>
              <TableCell>
                <Input aria-label="Poids" type="number" min={1} max={100} value={c.weight} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, weight: Number(e.target.value) } : r)))} className="h-9" />
              </TableCell>
              <TableCell>
                <Input aria-label="Note maximale" type="number" min={2} max={20} value={c.maxScore} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, maxScore: Number(e.target.value) } : r)))} className="h-9" />
              </TableCell>
              <TableCell>
                <Button variant="ghost" size="icon" aria-label="Supprimer le critère" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionCard>
  )
}

function slugKey(label: string, i: number) {
  const k = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30)
  return k.length >= 2 ? k : `critere_${String.fromCharCode(97 + i)}`
}

function ParticipantsSection({ event }: { event: ScientificEvent }) {
  const { refreshRegistrations } = useApp()
  const { data, reload } = useApi<{ total: number; stats: RegistrationStats }>(`/events/${event.id}/registrations?pageSize=1`)
  const [issuing, setIssuing] = useState(false)
  const stats = data?.stats
  const ended = new Date(event.endDate + 'T23:59:59') < new Date()

  async function issue() {
    setIssuing(true)
    try {
      const res = await apiFetch<{ issued: number }>(`/events/${event.id}/certificates/issue`, { body: {} })
      toast.success(`${res.issued} attestation(s) émise(s)`, { description: 'Uniquement pour les participants dont la présence a été enregistrée.' })
      await Promise.all([reload(), refreshRegistrations()])
    } catch (err) {
      toast.error('Émission impossible', { description: errorMessage(err) })
    } finally {
      setIssuing(false)
    }
  }

  const dl = (path: string, name: string) => downloadFile(path, name).catch((err) => toast.error('Téléchargement impossible', { description: errorMessage(err) }))

  return (
    <SectionCard
      title="Participants, présence et documents"
      description="Inscriptions, paiements, pointage des badges, attestations et rapport final."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/espace/participants" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
            <Users aria-hidden />
            Liste
          </Link>
          <Link href={`/espace/presence?event=${event.id}`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
            <ScanLine aria-hidden />
            Présence
          </Link>
        </div>
      }
    >
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Inscriptions actives', stats?.total ?? '—'],
          ['Paiements en attente', stats?.pendingPayment ?? '—'],
          ['Inscriptions confirmées', stats?.confirmed ?? '—'],
          ['Présents', (stats?.present as number | undefined) ?? '—'],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-lg border bg-surface p-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-xl font-semibold tabular-nums">{v as string | number}</dd>
          </div>
        ))}
      </dl>
      {typeof stats?.revenue === 'number' && <p className="mt-3 text-sm text-muted-foreground">Recettes encaissées : {formatDZD(stats.revenue)}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => dl(`/events/${event.id}/registrations.csv`, `participants-${event.slug}.csv`)}>
          <FileSpreadsheet aria-hidden />
          Export CSV
        </Button>
        <Button size="sm" disabled={issuing} onClick={issue} title={ended ? undefined : 'Possible également pendant la manifestation pour les participants déjà pointés'}>
          {issuing ? <Loader2 className="animate-spin" aria-hidden /> : <Award aria-hidden />}
          Émettre les attestations
        </Button>
        <Button variant="outline" size="sm" onClick={() => dl(`/events/${event.id}/final-report`, `rapport-final-${event.slug}.pdf`)}>
          <FileText aria-hidden />
          Rapport final
        </Button>
        <Link href={`/espace/archives?event=${event.id}`} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
          <Download aria-hidden />
          Actes &amp; archivage
        </Link>
      </div>
    </SectionCard>
  )
}
