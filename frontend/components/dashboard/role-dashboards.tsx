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
import { canDecide } from '@/components/events/decision-panel'
import { formatDate } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'

function historyActivities(events: ScientificEvent[], limit = 5): Activity[] {
  return events
    .flatMap((e) => e.history.map((h) => ({ ...h, event: e.title })))
    .sort((a, b) => (b.timestamp ?? b.date).localeCompare(a.timestamp ?? a.date))
    .slice(0, limit)
    .map((h) => ({
      id: h.id + h.event,
      icon: h.action === 'Refus' ? XCircle : h.action === 'Validation' ? CheckCircle2 : h.action === 'Soumission' ? Send : h.action === 'Création' ? CalendarPlus : ClipboardList,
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
  const { events, registrations, papers, user } = useApp()
  const mine = events.filter((e) => e.organizerId === user?.id)
  const pending = mine.filter((e) => ['attente_avis', 'attente_n2', 'attente_n3', 'validee_n2'].includes(e.status)).length
  const mineIds = mine.map((e) => e.id)
  return (
    <>
      <Greeting
        description="Pilotez vos manifestations, suivez leur validation et les inscriptions reçues."
        actions={<ActionLink href="/espace/manifestations/nouvelle" icon={CalendarPlus}>Nouvelle proposition</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Mes manifestations" value={mine.length} hint="Toutes années confondues" icon={CalendarCheck2} />
        <StatCard label="En cours de validation" value={pending} hint="Laboratoire, doyen ou Rectorat" icon={Hourglass} accent="navy" />
        <StatCard label="Inscriptions reçues" value={registrations.filter((r) => mineIds.includes(r.eventId) && r.status !== 'annulee').length} icon={Users} />
        <StatCard label="Communications reçues" value={mine.reduce((s, e) => s + (e.papersCount ?? 0), 0) || papers.filter((p) => mineIds.includes(p.eventId)).length} icon={FileText} accent="red" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
        <EventsQuickList title="Mes manifestations" events={mine.slice(0, 5)} empty="Aucune manifestation pour le moment." />
        <RecentActivity items={historyActivities(mine)} />
      </div>
      <ActivityChart />
    </>
  )
}

function ValidatorDashboard({ level }: { level: 'n2' | 'n3' | 'labo' | 'n1' | 'admin' | 'office' }) {
  const { events, user } = useApp()
  // Dossiers dont l'utilisateur voit le circuit complet (périmètre calculé par le serveur)
  const files = events.filter((e) => e.history.length > 0)
  const pool = level === 'labo' ? files.filter((e) => e.permissions?.canManageCommittee || e.permissions?.canSubmitAvis || e.status === 'attente_avis') : files
  const pending =
    level === 'labo'
      ? pool.filter((e) => e.permissions?.canSubmitAvis)
      : level === 'n1'
      ? pool.filter((e) => e.permissions?.canGiveOpinion)
      : level === 'admin' || level === 'office'
        ? pool.filter((e) => ['attente_avis', 'attente_n2', 'attente_n3'].includes(e.status))
        : pool.filter((e) => canDecide(user?.role, e))
  const validated = pool.filter((e) => e.status === 'validee')
  const refused = pool.filter((e) => e.status === 'refusee')
  const budget = validated.reduce((s, e) => s + (e.budgetAllocated ?? e.budget), 0)
  const titles = {
    n2: `Examinez les demandes de manifestations de votre faculté et l’avis du directeur de laboratoire, puis acceptez ou refusez chaque demande.`,
    n3: 'Validation finale des manifestations scientifiques de l’université.',
    labo: `Consultez les propositions de votre laboratoire${user?.affiliation ? ` (${user.affiliation})` : ''} et déposez votre avis officiel (PDF).`,
    n1: 'Suivez les manifestations de votre département et émettez un avis consultatif.',
    admin: 'Vue d’ensemble de la plateforme : circuit de validation, manifestations et inscriptions.',
    office: 'Suivi des propositions soumises (doyen puis Rectorat) et du programme validé. Consultation uniquement : les décisions relèvent du doyen et du Rectorat.',
  }
  return (
    <>
      <Greeting
        description={titles[level]}
        actions={
          level === 'admin' || level === 'office' ? (
            <ActionLink href="/espace/manifestations" icon={Gavel}>Toutes les manifestations</ActionLink>
          ) : (
            <ActionLink href="/espace/validations" icon={Gavel}>{level === 'labo' || level === 'n1' ? 'Avis à émettre' : level === 'n2' ? 'Demandes à accepter' : 'Demandes à valider'}</ActionLink>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={level === 'office' ? 'En cours de validation' : 'En attente de décision'} value={pending.length} hint={level === 'office' ? 'Doyen ou Rectorat' : 'À traiter en priorité'} icon={Hourglass} accent="red" />
        <StatCard label="Validées" value={validated.length} hint="Dans votre périmètre" icon={CheckCircle2} />
        <StatCard label="Refusées" value={refused.length} icon={XCircle} accent="navy" />
        <StatCard label="Budget validé" value={formatDZD(budget)} hint="Budget alloué par le Rectorat" icon={Coins} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
        <EventsQuickList title={level === 'office' ? 'Propositions en cours de validation' : 'Demandes en attente'} events={pending} empty="Aucune demande en attente. Tout est à jour." href={level === 'office' ? '/espace/manifestations' : '/espace/validations'} />
        <StatusDistribution events={pool} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
        <ActivityChart title="Activité de l’université" />
        <RecentActivity items={historyActivities(pool)} />
      </div>
    </>
  )
}

function PresidentDashboard() {
  const { papers } = useApp()
  const list = papers
  const eventTitle = list[0]?.eventTitle
  const unassigned = list.filter((p) => p.assignedReviewers.length === 0 && p.status !== 'retire').length
  const reviewsReceived = list.reduce((s, p) => s + p.reviews.length, 0)
  const decided = list.filter((p) => p.finalDecision)
  const accepted = decided.filter((p) => p.finalDecision !== 'refuse').length
  const tracks = Array.from(new Set(list.map((p) => p.track)))
  return (
    <>
      <Greeting
        description={`Comité scientifique${eventTitle ? ` — ${eventTitle}` : ''} : affectation des évaluateurs et décisions finales.`}
        actions={<ActionLink href="/espace/comite" icon={ClipboardCheck}>Gérer les communications</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Communications reçues" value={list.length} icon={FileText} />
        <StatCard label="Sans évaluateur" value={unassigned} hint="À affecter" icon={Hourglass} accent="red" />
        <StatCard label="Évaluations reçues" value={reviewsReceived} icon={ClipboardCheck} accent="navy" />
        <StatCard label="Taux d’acceptation" value={decided.length ? `${Math.round((accepted / decided.length) * 100)} %` : '—'} hint={`${decided.length} décision(s) rendue(s)`} icon={Award} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Avancement par thématique">
          <ul className="flex flex-col gap-5">
            {tracks.map((t) => {
              const inTrack = list.filter((p) => p.track === t)
              const expected = inTrack.reduce((s, p) => s + p.assignedReviewers.length, 0)
              const done = inTrack.reduce((s, p) => s + p.reviews.length, 0)
              const value = expected ? Math.round((done / expected) * 100) : 0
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
            {list.slice(0, 6).map((p) => (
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
  const assigned = papers
  const done = assigned.filter((p) => p.reviews.length > 0).length
  const due = assigned.map((p) => p.assignment?.dueAt).filter((d): d is string => !!d).sort()[0]
  return (
    <>
      <Greeting description="Évaluez les communications qui vous ont été confiées. L’anonymat des auteurs est garanti (double aveugle)." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Articles assignés" value={assigned.length} icon={FileText} />
        <StatCard label="Évaluations rendues" value={done} icon={CheckCircle2} />
        <StatCard label="Échéance" value={due ? formatDate(due) : '—'} hint="Remise des rapports" icon={CalendarClock} accent="red" />
      </div>
      <SectionCard title="À évaluer" actions={<Link href="/espace/evaluations" className="text-sm font-medium text-primary hover:underline">Tout voir</Link>}>
        <ul className="-my-3 flex flex-col divide-y">
          {assigned.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucun article ne vous est assigné pour le moment.</li>}
          {assigned.map((p) => {
            const isDone = p.reviews.length > 0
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
  const { papers } = useApp()
  const mine = papers
  return (
    <>
      <Greeting
        description="Soumettez vos communications et suivez leur évaluation."
        actions={<ActionLink href="/espace/soumissions/nouvelle" icon={FilePlus2}>Nouvelle soumission</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Soumissions" value={mine.length} icon={FileText} />
        <StatCard label="En évaluation" value={mine.filter((p) => p.status === 'en_evaluation' || p.status === 'soumis' || p.status === 'revise').length} icon={Hourglass} accent="navy" />
        <StatCard label="Acceptées" value={mine.filter((p) => p.status === 'accepte' || p.status === 'accepte_reserve').length} icon={Award} />
      </div>
      <SectionCard title="Mes communications" actions={<Link href="/espace/soumissions" className="text-sm font-medium text-primary hover:underline">Tout voir</Link>}>
        <ul className="-my-3 flex flex-col divide-y">
          {mine.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucune communication soumise pour l’instant.</li>}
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
  const { myRegistrations: registrations, events } = useApp()
  const mine = registrations
  const today = new Date().toISOString().slice(0, 10)
  const next = mine.find((r) => r.status !== 'annulee' && (events.find((e) => e.id === r.eventId)?.endDate ?? '') >= today)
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
        <StatCard label="Attestations" value={mine.filter((r) => r.documents?.certificate).length} icon={Award} accent="navy" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard title="Mes inscriptions" actions={<Link href="/espace/inscriptions" className="text-sm font-medium text-primary hover:underline">Gérer</Link>}>
          <ul className="-my-3 flex flex-col divide-y">
            {mine.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucune inscription pour l’instant.</li>}
            {mine.map((r) => {
              const e = events.find((x) => x.id === r.eventId)
              return (
                <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{e?.title ?? r.eventTitle}</span>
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
  const { data: events } = useApi<Array<{ id: string; title: string; startDate: string; endDate: string; confirmed: number; present: number }>>('/attendance/events')
  const { data: recent } = useApi<Array<{ id: string; name: string; category: string; eventTitle: string; checkedInAt: string }>>('/attendance/recent')
  const today = new Date().toISOString().slice(0, 10)
  const current = (events ?? []).filter((e) => e.endDate >= today)
  const focus = current.find((e) => e.startDate <= today) ?? current[0]
  const expected = focus?.confirmed ?? 0
  const present = focus?.present ?? 0
  const rate = expected ? Math.round((present / expected) * 100) : 0
  return (
    <>
      <Greeting
        description={`Accueil des participants${focus ? ` – ${focus.title}` : ''}.`}
        actions={<ActionLink href={`/espace/presence${focus ? `?event=${focus.id}` : ''}`} icon={ScanLine}>Ouvrir le contrôle de présence</ActionLink>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Participants attendus" value={expected} hint="Inscriptions confirmées" icon={Users} />
        <StatCard label="Présents" value={present} icon={UserCheck} />
        <StatCard label="Taux de présence" value={`${rate} %`} icon={CalendarCheck2} accent="navy" />
      </div>
      <SectionCard title="Derniers enregistrements">
        <ul className="-my-3 flex flex-col divide-y">
          {(recent ?? []).slice(0, 8).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="min-w-0 truncate font-medium">{r.name} <span className="font-normal text-muted-foreground">· {r.eventTitle}</span></span>
              <span className="shrink-0 text-muted-foreground">{new Date(r.checkedInAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            </li>
          ))}
          {(recent ?? []).length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucune présence enregistrée pour l’instant.</li>}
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
    case 'chef_departement':
      return <ValidatorDashboard level="n1" />
    case 'admin':
      return <ValidatorDashboard level="admin" />
    case 'service_manifestations':
      return <ValidatorDashboard level="office" />
    default:
      return null
  }
}
