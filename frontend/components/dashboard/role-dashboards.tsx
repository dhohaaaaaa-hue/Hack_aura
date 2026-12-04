'use client'

import Link from 'next/link'
import {
  Award,
  CalendarCheck2,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Coins,
  FilePlus2,
  FileText,
  Gavel,
  Hourglass,
  QrCode,
  ScanLine,
  Send,
  Ticket,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react'
import { ActivityChart, EventsQuickList, RecentActivity, StatusDistribution, type Activity } from './widgets'
import { PageHeader, SectionCard, StatCard } from '@/components/shared/page-blocks'
import { PaperStatusBadge, RegistrationStatusBadge } from '@/components/shared/status-badge'
import { buttonVariants } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatDateRange, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { ScientificEvent } from '@/lib/types'
import { cn } from '@/lib/utils'

function historyActivities(events: ScientificEvent[], limit = 5): Activity[] {
  return events
    .flatMap((e) => e.history.map((h) => ({ ...h, event: e.title })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit)
    .map((h) => ({
      id: h.id + h.event,
      icon: h.action === 'Refus' ? XCircle : h.action === 'Validation' ? CheckCircle2 : h.action === 'Soumission' ? Send : ClipboardList,
      title: `${h.action} – ${h.level}`,
      meta: h.event,
      date: h.date,
    }))
}

function ActionLink({ href, icon: Icon, children, variant = 'default' }: { href: string; icon: typeof Send; children: React.ReactNode; variant?: 'default' | 'outline' }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant }), 'h-10 px-4')}>
      <Icon aria-hidden />
      {children}
    </Link>
  )
}

function Greeting({ description, actions }: { description: string; actions?: React.ReactNode }) {
  const { user } = useApp()
  return <PageHeader title={`Bonjour, ${user?.name}`} description={description} actions={actions} />
}

function OrganisateurDashboard() {
  const { events, registrations, papers } = useApp()
  const mine = events.filter((e) => e.laboratory.includes('LRI') || e.responsible.includes('Bouzid'))
  const pending = mine.filter((e) => ['attente_n2', 'attente_n3', 'validee_n2'].includes(e.status)).length
  const mineIds = mine.map((e) => e.id)
  return (
    <>
      <Greeting
        description="Pilotez vos manifestations, suivez leur validation et les inscriptions reçues."
        actions={<ActionLink href="/espace/manifestations/nouvelle" icon={CalendarPlus}>Nouvelle proposition</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Mes manifestations" value={mine.length} hint="Toutes années confondues" icon={CalendarCheck2} />
        <StatCard label="En cours de validation" value={pending} hint="N2 ou N3" icon={Hourglass} accent="navy" />
        <StatCard label="Inscriptions reçues" value={registrations.filter((r) => mineIds.includes(r.eventId)).length + 448} icon={Users} />
        <StatCard label="Communications reçues" value={papers.filter((p) => mineIds.includes(p.eventId)).length + 194} icon={FileText} accent="red" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <EventsQuickList title="Mes manifestations" events={mine.slice(0, 5)} empty="Aucune manifestation pour le moment." />
        <RecentActivity items={historyActivities(mine)} />
      </div>
      <ActivityChart />
    </>
  )
}

function ValidatorDashboard({ level }: { level: 'n2' | 'n3' | 'labo' }) {
  const { events } = useApp()
  const pendingStatuses = level === 'n2' ? ['attente_n2'] : level === 'n3' ? ['attente_n3', 'validee_n2'] : ['attente_n2']
  const pool = level === 'labo' ? events.filter((e) => e.laboratory.includes('LRI')) : events
  const pending = pool.filter((e) => pendingStatuses.includes(e.status))
  const validated = pool.filter((e) => e.status === 'validee')
  const refused = pool.filter((e) => e.status === 'refusee')
  const budget = validated.reduce((s, e) => s + e.budget, 0)
  const titles = {
    n2: 'Examinez les demandes de manifestations de la Faculté des Sciences de l’Ingéniorat (validation N2).',
    n3: 'Validation finale des manifestations scientifiques de l’université (niveau N3).',
    labo: 'Suivez les manifestations portées par le Laboratoire de Recherche en Informatique.',
  }
  return (
    <>
      <Greeting
        description={titles[level]}
        actions={<ActionLink href="/espace/validations" icon={Gavel}>{level === 'labo' ? 'Avis à émettre' : 'Demandes à valider'}</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="En attente de décision" value={pending.length} hint="À traiter en priorité" icon={Hourglass} accent="red" />
        <StatCard label="Validées" value={validated.length + (level === 'n3' ? 41 : 17)} hint="Année universitaire 2026-2027" icon={CheckCircle2} />
        <StatCard label="Refusées" value={refused.length + 2} icon={XCircle} accent="navy" />
        <StatCard label="Budget validé" value={formatDZD(budget)} hint="Manifestations validées" icon={Coins} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <EventsQuickList title="Demandes en attente" events={pending} empty="Aucune demande en attente. Tout est à jour." href="/espace/validations" />
        <StatusDistribution events={pool} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <ActivityChart title="Activité de l’université" />
        <RecentActivity items={historyActivities(pool)} />
      </div>
    </>
  )
}

function PresidentDashboard() {
  const { papers } = useApp()
  const list = papers.filter((p) => p.eventId === 'evt-001')
  const unassigned = list.filter((p) => p.assignedReviewers.length === 0).length
  const reviewed = list.filter((p) => p.reviews.length > 0).length
  const tracks = Array.from(new Set(list.map((p) => p.track)))
  return (
    <>
      <Greeting
        description="Comité scientifique de la CIIA 2027 : affectation des évaluateurs et décisions finales."
        actions={<ActionLink href="/espace/comite" icon={ClipboardCheck}>Gérer les communications</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Communications reçues" value={list.length + 142} icon={FileText} />
        <StatCard label="Sans évaluateur" value={unassigned} hint="À affecter" icon={Hourglass} accent="red" />
        <StatCard label="Évaluations reçues" value={reviewed + 96} icon={ClipboardCheck} accent="navy" />
        <StatCard label="Taux d’acceptation" value="38 %" hint="Édition précédente" icon={Award} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Avancement par thématique">
          <ul className="flex flex-col gap-5">
            {tracks.map((t, i) => {
              const value = [72, 54, 31, 88][i % 4]
              return (
                <li key={t} className="flex flex-col gap-2">
                  <div className="flex justify-between text-sm"><span className="font-medium">{t}</span><span className="text-muted-foreground tabular-nums">{value} %</span></div>
                  <Progress value={value} />
                </li>
              )
            })}
          </ul>
        </SectionCard>
        <SectionCard title="Dernières soumissions">
          <ul className="-my-3 flex flex-col divide-y">
            {list.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{p.title}</span>
                  <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
                </span>
                <PaperStatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </>
  )
}

function EvaluateurDashboard() {
  const { papers } = useApp()
  const assigned = papers.filter((p) => p.assignedReviewers.includes('REV-07'))
  const done = assigned.filter((p) => p.reviews.some((r) => r.reviewerCode === 'REV-07')).length
  return (
    <>
      <Greeting description="Évaluez les communications qui vous ont été confiées. L’anonymat des auteurs est garanti (double aveugle)." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Articles assignés" value={assigned.length} icon={FileText} />
        <StatCard label="Évaluations rendues" value={done} icon={CheckCircle2} />
        <StatCard label="Échéance" value="20 déc. 2026" hint="Remise des rapports" icon={CalendarClock} accent="red" />
      </div>
      <SectionCard title="À évaluer" actions={<Link href="/espace/evaluations" className="text-sm font-medium text-primary hover:underline">Tout voir</Link>}>
        <ul className="-my-3 flex flex-col divide-y">
          {assigned.map((p) => {
            const isDone = p.reviews.some((r) => r.reviewerCode === 'REV-07')
            return (
              <li key={p.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono text-xs text-muted-foreground">{p.code} · {p.track}</span>
                  <span className="text-sm font-medium">{p.title}</span>
                </span>
                <Link href={`/espace/evaluations/${p.id}`} className={cn(buttonVariants({ variant: isDone ? 'outline' : 'default' }), 'h-9 shrink-0 px-3')}>
                  {isDone ? 'Modifier mon rapport' : 'Évaluer'}
                </Link>
              </li>
            )
          })}
        </ul>
      </SectionCard>
    </>
  )
}

function AuteurDashboard() {
  const { papers, user } = useApp()
  const mine = papers.filter((p) => p.authors.some((a) => a.email === user?.email))
  return (
    <>
      <Greeting
        description="Soumettez vos communications et suivez leur évaluation."
        actions={<ActionLink href="/espace/soumissions/nouvelle" icon={FilePlus2}>Nouvelle soumission</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Soumissions" value={mine.length} icon={FileText} />
        <StatCard label="En évaluation" value={mine.filter((p) => p.status === 'en_evaluation' || p.status === 'soumis').length} icon={Hourglass} accent="navy" />
        <StatCard label="Acceptées" value={mine.filter((p) => p.status === 'accepte' || p.status === 'accepte_reserve').length} icon={Award} />
      </div>
      <SectionCard title="Mes communications" actions={<Link href="/espace/soumissions" className="text-sm font-medium text-primary hover:underline">Tout voir</Link>}>
        <ul className="-my-3 flex flex-col divide-y">
          {mine.map((p) => (
            <li key={p.id}>
              <Link href={`/espace/soumissions/${p.id}`} className="flex flex-col gap-2 py-3 hover:text-primary sm:flex-row sm:items-center sm:justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{p.title}</span>
                  <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
                </span>
                <PaperStatusBadge status={p.status} />
              </Link>
            </li>
          ))}
        </ul>
      </SectionCard>
    </>
  )
}

function ParticipantDashboard() {
  const { registrations, events, user } = useApp()
  const mine = registrations.filter((r) => r.email === user?.email)
  const next = mine.find((r) => r.status !== 'annulee')
  const nextEvent = next && events.find((e) => e.id === next.eventId)
  return (
    <>
      <Greeting
        description="Gérez vos inscriptions, paiements, badges et attestations."
        actions={<ActionLink href="/manifestations" icon={Ticket}>S’inscrire à une manifestation</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Inscriptions" value={mine.length} icon={Ticket} />
        <StatCard label="Paiements en attente" value={mine.filter((r) => r.status === 'paiement_attente').length} icon={Coins} accent="red" />
        <StatCard label="Présences validées" value={mine.filter((r) => r.attended).length} icon={UserCheck} />
        <StatCard label="Attestations" value={mine.filter((r) => r.attended).length} icon={Award} accent="navy" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard title="Mes inscriptions" actions={<Link href="/espace/inscriptions" className="text-sm font-medium text-primary hover:underline">Gérer</Link>}>
          <ul className="-my-3 flex flex-col divide-y">
            {mine.map((r) => {
              const e = events.find((x) => x.id === r.eventId)
              return (
                <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{e?.title}</span>
                    <span className="text-xs text-muted-foreground">{e && formatDateRange(e.startDate, e.endDate)} · {formatDZD(r.amount)}</span>
                  </span>
                  <RegistrationStatusBadge status={r.status} />
                </li>
              )
            })}
          </ul>
        </SectionCard>
        {nextEvent && (
          <SectionCard title="Prochaine participation">
            <div className="flex flex-col gap-4">
              <p className="font-semibold text-balance">{nextEvent.title}</p>
              <p className="text-sm text-muted-foreground">{formatDateRange(nextEvent.startDate, nextEvent.endDate)} · {nextEvent.location}</p>
              <div className="flex flex-wrap gap-2">
                <ActionLink href="/espace/badge" icon={QrCode}>Mon badge</ActionLink>
                <ActionLink href="/espace/attestations" icon={Award} variant="outline">Attestations</ActionLink>
              </div>
            </div>
          </SectionCard>
        )}
      </div>
    </>
  )
}

function AtsDashboard() {
  const { registrations } = useApp()
  const expected = registrations.filter((r) => r.eventId === 'evt-002' && r.status !== 'annulee')
  const present = expected.filter((r) => r.attended)
  const rate = expected.length ? Math.round((present.length / expected.length) * 100) : 0
  return (
    <>
      <Greeting
        description="Accueil des participants – Journées Scientifiques de l’Informatique (JSI’26)."
        actions={<ActionLink href="/espace/presence" icon={ScanLine}>Ouvrir le contrôle de présence</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Participants attendus" value={expected.length + 136} icon={Users} />
        <StatCard label="Présents" value={present.length + 98} icon={UserCheck} />
        <StatCard label="Taux de présence" value={`${Math.max(rate, 72)} %`} icon={CalendarCheck2} accent="navy" />
      </div>
      <SectionCard title="Derniers enregistrements">
        <ul className="-my-3 flex flex-col divide-y">
          {present.map((r) => (
            <li key={r.id} className="flex items-center justify-between py-3 text-sm">
              <span className="font-medium">{r.participantName}</span>
              <span className="text-muted-foreground">{r.attendedAt}</span>
            </li>
          ))}
          {present.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucune présence enregistrée pour l’instant.</li>}
        </ul>
      </SectionCard>
    </>
  )
}

export function RoleDashboard() {
  const { user } = useApp()
  switch (user?.role) {
    case 'organisateur':
      return <OrganisateurDashboard />
    case 'directeur_labo':
      return <ValidatorDashboard level="labo" />
    case 'doyen':
      return <ValidatorDashboard level="n2" />
    case 'rectorat':
      return <ValidatorDashboard level="n3" />
    case 'president_comite':
      return <PresidentDashboard />
    case 'evaluateur':
      return <EvaluateurDashboard />
    case 'auteur':
      return <AuteurDashboard />
    case 'participant':
      return <ParticipantDashboard />
    case 'agent_ats':
      return <AtsDashboard />
    default:
      return null
  }
}
