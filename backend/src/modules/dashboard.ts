/**
 * Tableau de bord de pilotage (application séparée, servie sous /dashboard).
 *
 * Règles d'accès (CDC Hackathon R6, § 3, matrice RBAC : A2 organisateur, A3 ATS, N1 département,
 * N2 faculté, N3 rectorat, N4 directeur de labo) — toujours calculées par le serveur à partir de la session :
 *  - Rectorat (N3) et administrateur : toute l'université ; seuls à GÉRER les objectifs annuels.
 *  - Doyen (N2) : sa faculté.   - Chef de département (N1) : son département, en lecture seule (◎ sur les deux modules).
 *  - Directeur de laboratoire (N4) : son laboratoire.   - Organisateur (A2) : ses manifestations.
 *  - Président du comité : tableau de bord du comité (CO-06) — avancement, notes, décisions, relance des retardataires.
 *  - Agent ATS (A3) : inscrits et présences des manifestations validées (sans budget ni évaluation).
 *  - Étudiants (A1), auteurs, évaluateurs, participants : aucun accès.
 * Rapport final (PO-04) : organisateur, N4, doyen (N2) et Rectorat (N3).
 * Les brouillons ne sont visibles que de leur organisateur, du directeur de leur laboratoire et de l'administrateur.
 */
import { Router } from 'express'
import { z } from 'zod'
import { hasRole, type AuthContext, type UiRole } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { badRequest, forbidden, notFound } from '../common/errors.js'
import { eventHasEnded } from '../common/event-time.js'
import { notify } from '../common/notify.js'
import { canManageEvent } from '../common/permissions.js'
import { route } from '../common/http.js'
import { prisma } from '../common/prisma.js'
import { categoryLabel, eventTypeLabel } from '../common/serializers.js'
import { contentDisposition } from '../common/storage.js'
import type { EventStatus, Prisma } from '../generated/prisma/client.js'

export const dashboardRouter = Router()

export type ScopeLevel = 'university' | 'faculty' | 'department' | 'laboratory' | 'organizer' | 'attendance'

export interface DashboardScope {
  level: ScopeLevel
  label: string
  role: UiRole
  /** Gérer le tableau de bord (objectifs annuels) */
  canManage: boolean
  /** Budget, recettes et paiements */
  financial: boolean
  /** Soumissions et évaluations */
  scientific: boolean
  where: Prisma.EventWhereInput
}

const NOT_DRAFT: Prisma.EventWhereInput = { status: { not: 'DRAFT' } }

/** Périmètre du tableau de bord pour l'espace actif de la session (jamais fourni par le client). */
export async function dashboardScope(auth: AuthContext): Promise<DashboardScope> {
  const role = auth.activeRole
  const scopes = (r: 'DEAN' | 'DEPARTMENT_HEAD' | 'LAB_DIRECTOR') => auth.scopes.filter((s) => s.role === r)
  const canManage = hasRole(auth, 'RECTORATE') // ADMIN inclus
  switch (role) {
    case 'admin':
      if (!auth.roles.has('ADMIN')) break
      return { level: 'university', label: 'Université Badji Mokhtar – Annaba', role, canManage: true, financial: true, scientific: true, where: {} }
    case 'rectorat':
      if (!auth.roles.has('RECTORATE')) break
      return { level: 'university', label: 'Université Badji Mokhtar – Annaba', role, canManage, financial: true, scientific: true, where: NOT_DRAFT }
    case 'doyen': {
      const ids = scopes('DEAN').map((s) => s.facultyId).filter((x): x is string => !!x)
      if (!ids.length) break
      const fac = await prisma.faculty.findMany({ where: { id: { in: ids } } })
      return { level: 'faculty', label: fac.map((f) => f.name).join(', '), role, canManage: false, financial: true, scientific: true, where: { facultyId: { in: ids }, ...NOT_DRAFT } }
    }
    case 'chef_departement': {
      const ids = scopes('DEPARTMENT_HEAD').map((s) => s.departmentId).filter((x): x is string => !!x)
      if (!ids.length) break
      const deps = await prisma.department.findMany({ where: { id: { in: ids } } })
      return { level: 'department', label: deps.map((d) => d.name).join(', '), role, canManage: false, financial: true, scientific: true, where: { departmentId: { in: ids }, ...NOT_DRAFT } }
    }
    case 'directeur_labo': {
      const ids = scopes('LAB_DIRECTOR').map((s) => s.laboratoryId).filter((x): x is string => !!x)
      if (!ids.length) break
      const labs = await prisma.laboratory.findMany({ where: { id: { in: ids } } })
      return { level: 'laboratory', label: labs.map((l) => `${l.name} (${l.acronym})`).join(', '), role, canManage: false, financial: true, scientific: true, where: { OR: [{ laboratoryId: { in: ids } }, { organizerId: auth.user.id }] } }
    }
    case 'organisateur':
    case 'president_comite': {
      const presided = await prisma.committeeMember.findMany({ where: { userId: auth.user.id, role: 'PRESIDENT' }, select: { eventId: true } })
      return {
        level: 'organizer',
        label: 'Mes manifestations',
        role,
        canManage: false,
        financial: role === 'organisateur',
        scientific: true,
        where: { OR: [{ organizerId: auth.user.id }, { id: { in: presided.map((p) => p.eventId) }, status: 'APPROVED' }] },
      }
    }
    case 'agent_ats':
      if (!auth.roles.has('ATS_AGENT')) break
      return { level: 'attendance', label: 'Accueil et présences', role, canManage: false, financial: false, scientific: false, where: { status: 'APPROVED' } }
    default:
      break
  }
  throw forbidden('Le tableau de bord est réservé au personnel chargé du pilotage des manifestations.')
}

const query = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  facultyId: z.string().max(40).optional(),
})

async function scopedEvents(scope: DashboardScope, q: z.infer<typeof query>) {
  const and: Prisma.EventWhereInput[] = [scope.where]
  if (q.year) and.push({ startDate: { gte: new Date(Date.UTC(q.year, 0, 1)), lt: new Date(Date.UTC(q.year + 1, 0, 1)) } })
  // Filtre facultatif par faculté : il ne peut que RESTREINDRE le périmètre.
  if (q.facultyId) and.push({ facultyId: q.facultyId })
  return prisma.event.findMany({
    where: { AND: and },
    include: {
      faculty: { select: { name: true } },
      laboratory: { select: { name: true, acronym: true } },
      validations: { select: { level: true, action: true, toStatus: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
      registrations: { select: { status: true, category: true, amount: true, attendances: { select: { id: true } }, payment: { select: { amount: true } }, documents: { select: { kind: true, revokedAt: true } } } },
      submissions: { select: { status: true, assignments: { select: { status: true } } } },
    },
    orderBy: { startDate: 'asc' },
  })
}

type Ev = Awaited<ReturnType<typeof scopedEvents>>[number]

const statusKey: Record<EventStatus, string> = {
  DRAFT: 'brouillon',
  PENDING_N2: 'attente_n2',
  PENDING_N3: 'attente_n3',
  APPROVED: 'validee',
  REJECTED: 'refusee',
  CHANGES_REQUESTED: 'a_corriger',
}

const days = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 86400_000
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)

function eventRow(e: Ev, scope: DashboardScope) {
  const regs = e.registrations.filter((r) => r.status !== 'CANCELLED')
  const confirmed = regs.filter((r) => r.status === 'CONFIRMED')
  const present = confirmed.filter((r) => r.attendances.length > 0)
  const subs = e.submissions.filter((s) => s.status !== 'WITHDRAWN')
  const now = new Date()
  const phase = e.status !== 'APPROVED' ? 'dossier' : eventHasEnded(e) ? 'terminee' : e.startDate <= now ? 'en_cours' : 'a_venir'
  return {
    id: e.id,
    slug: e.slug,
    title: e.title,
    type: eventTypeLabel[e.type],
    status: statusKey[e.status],
    phase,
    startDate: e.startDate.toISOString().slice(0, 10),
    endDate: e.endDate.toISOString().slice(0, 10),
    faculty: e.faculty.name,
    laboratory: e.laboratory ? `${e.laboratory.name} (${e.laboratory.acronym})` : (e.laboratoryOther ?? ''),
    /** PO-04 : rapport final transmis à N2 et N3 (et à l'organisateur) une fois la manifestation terminée */
    finalReport: phase === 'terminee' && ['university', 'faculty', 'laboratory', 'organizer'].includes(scope.level) && scope.role !== 'president_comite',
    registrations: regs.length,
    confirmed: confirmed.length,
    present: present.length,
    ...(scope.scientific ? { submissions: subs.length, accepted: subs.filter((s) => s.status === 'ACCEPTED').length } : {}),
    ...(scope.financial
      ? {
          budgetRequested: Number(e.budgetRequested),
          budgetAllocated: e.budgetAllocated == null ? null : Number(e.budgetAllocated),
          revenue: e.registrations.reduce((s, r) => s + Number(r.payment?.amount ?? 0), 0),
        }
      : {}),
  }
}

export async function dashboardOverview(auth: AuthContext, q: z.infer<typeof query>) {
  const scope = await dashboardScope(auth)
  const events = await scopedEvents(scope, q)
  const now = new Date()
  const byStatus = Object.fromEntries(Object.values(statusKey).map((k) => [k, 0])) as Record<string, number>
  for (const e of events) byStatus[statusKey[e.status]]++
  const approved = events.filter((e) => e.status === 'APPROVED')

  const regs = events.flatMap((e) => e.registrations)
  const active = regs.filter((r) => r.status !== 'CANCELLED')
  const confirmed = active.filter((r) => r.status === 'CONFIRMED')
  const present = confirmed.filter((r) => r.attendances.length > 0)
  const ended = approved.filter((e) => eventHasEnded(e, now))
  const confirmedEnded = ended.flatMap((e) => e.registrations).filter((r) => r.status === 'CONFIRMED')
  const presentEnded = confirmedEnded.filter((r) => r.attendances.length > 0)

  const subs = events.flatMap((e) => e.submissions).filter((s) => s.status !== 'WITHDRAWN')
  const decided = subs.filter((s) => s.status === 'ACCEPTED' || s.status === 'REJECTED')
  const assignments = subs.flatMap((s) => s.assignments).filter((a) => a.status !== 'DECLINED')

  // Délais du circuit de validation : soumission → décision N2 → décision N3
  const n2Delays: number[] = []
  const n3Delays: number[] = []
  for (const e of events) {
    const submit = e.validations.find((v) => v.action === 'SUBMIT')
    const n2 = e.validations.find((v) => v.level === 'N2_FACULTY' && v.action !== 'OPINION')
    const n3 = e.validations.find((v) => v.level === 'N3_RECTORATE' && v.action !== 'OPINION')
    if (submit && n2) n2Delays.push(days(submit.createdAt, n2.createdAt))
    if (n2 && n3) n3Delays.push(days(n2.createdAt, n3.createdAt))
  }

  const months = new Map<string, number>()
  for (const e of events) {
    const m = e.startDate.toISOString().slice(0, 7)
    months.set(m, (months.get(m) ?? 0) + 1)
  }
  const types = new Map<string, number>()
  for (const e of events) types.set(eventTypeLabel[e.type], (types.get(eventTypeLabel[e.type]) ?? 0) + 1)
  const units = new Map<string, { events: number; participants: number }>()
  for (const e of events) {
    const name = scope.level === 'university' ? e.faculty.name : e.laboratory ? e.laboratory.acronym : (e.laboratoryOther ?? 'Autre')
    const u = units.get(name) ?? { events: 0, participants: 0 }
    u.events++
    u.participants += e.registrations.filter((r) => r.status === 'CONFIRMED').length
    units.set(name, u)
  }
  const cats = new Map<string, number>()
  for (const r of active) cats.set(categoryLabel[r.category], (cats.get(categoryLabel[r.category]) ?? 0) + 1)
  const subStatus = new Map<string, number>()
  const subLabel: Record<string, string> = { SUBMITTED: 'Soumise', UNDER_REVIEW: 'En évaluation', ACCEPTED: 'Acceptée', MINOR_REVISION: 'Révision', REVISED: 'Révisée', REJECTED: 'Refusée' }
  for (const s of subs) subStatus.set(subLabel[s.status] ?? s.status, (subStatus.get(subLabel[s.status] ?? s.status) ?? 0) + 1)

  // Dossiers qui attendent une décision de l'utilisateur
  const pendingStatus: EventStatus | null = scope.role === 'doyen' ? 'PENDING_N2' : scope.role === 'rectorat' ? 'PENDING_N3' : null
  const pending = pendingStatus
    ? events
        .filter((e) => e.status === pendingStatus)
        .map((e) => ({ id: e.id, title: e.title, since: (e.validations.at(-1)?.createdAt ?? e.updatedAt).toISOString(), level: pendingStatus === 'PENDING_N2' ? 'N2' : 'N3' }))
    : []

  const year = q.year ?? null
  const target = year ? await prisma.dashboardTarget.findUnique({ where: { year } }) : null
  const certificates = regs.reduce((s, r) => s + r.documents.filter((d) => d.kind === 'CERTIFICATE' && !d.revokedAt).length, 0)

  const finance = scope.financial
    ? {
        budgetRequested: events.reduce((s, e) => s + Number(e.budgetRequested), 0),
        budgetAllocated: approved.reduce((s, e) => s + Number(e.budgetAllocated ?? 0), 0),
        revenue: regs.reduce((s, r) => s + Number(r.payment?.amount ?? 0), 0),
        paid: regs.filter((r) => r.payment).length,
        pendingAmount: active.filter((r) => r.status === 'PENDING_PAYMENT').reduce((s, r) => s + Number(r.amount), 0),
      }
    : null

  return {
    scope: { level: scope.level, label: scope.label, role: scope.role, canManage: scope.canManage, financial: scope.financial, scientific: scope.scientific },
    year,
    generatedAt: now.toISOString(),
    kpis: {
      events: {
        total: events.length,
        byStatus,
        published: approved.length,
        upcoming: approved.filter((e) => e.startDate > now).length,
        finished: ended.length,
      },
      registrations: {
        total: active.length,
        confirmed: confirmed.length,
        pendingPayment: active.filter((r) => r.status === 'PENDING_PAYMENT').length,
        present: present.length,
        /** Taux de présence calculé sur les manifestations terminées */
        attendanceRate: pct(presentEnded.length, confirmedEnded.length),
        certificates,
      },
      ...(scope.scientific
        ? {
            submissions: {
              total: subs.length,
              accepted: subs.filter((s) => s.status === 'ACCEPTED').length,
              rejected: subs.filter((s) => s.status === 'REJECTED').length,
              pending: subs.length - decided.length,
              acceptanceRate: pct(subs.filter((s) => s.status === 'ACCEPTED').length, decided.length),
              reviewsAssigned: assignments.length,
              reviewsDone: assignments.filter((a) => a.status === 'SUBMITTED').length,
            },
          }
        : {}),
      ...(finance ? { finance } : {}),
      validation: { avgN2Days: avg(n2Delays), avgN3Days: avg(n3Delays) },
    },
    charts: {
      eventsByMonth: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count })),
      eventsByType: [...types.entries()].map(([label, count]) => ({ label, count })),
      byUnit: [...units.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.events - a.events),
      registrationsByCategory: [...cats.entries()].map(([label, count]) => ({ label, count })),
      ...(scope.scientific ? { submissionsByStatus: [...subStatus.entries()].map(([label, count]) => ({ label, count })) } : {}),
    },
    targets: target
      ? {
          year: target.year,
          events: target.events,
          participants: target.participants,
          submissions: target.submissions,
          budgetEnvelope: scope.financial ? Number(target.budgetEnvelope) : null,
          updatedAt: target.updatedAt.toISOString(),
        }
      : null,
    pending,
    events: events.map((e) => eventRow(e, scope)),
  }
}

route(
  dashboardRouter,
  '/dashboard',
  {
    method: 'get',
    path: '/overview',
    tags: ['Tableau de bord'],
    summary: 'Indicateurs de pilotage, calculés dans le périmètre de l’espace actif (Rectorat : université ; Doyen : faculté ; N1 : département ; N4 : laboratoire ; organisateur : ses manifestations ; ATS : présences)',
    auth: true,
    query,
  },
  async ({ auth, query: q }) => dashboardOverview(auth, q),
)

route(
  dashboardRouter,
  '/dashboard',
  { method: 'get', path: '/export.csv', tags: ['Tableau de bord'], summary: 'Export CSV des manifestations du périmètre', auth: true, produces: 'csv', query },
  async ({ auth, query: q, res }) => {
    const data = await dashboardOverview(auth, q)
    const esc = (v: unknown) => {
      const s = String(v ?? '')
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
      return `"${safe.replace(/"/g, '""')}"`
    }
    const cols: Array<[string, (e: (typeof data.events)[number]) => unknown]> = [
      ['Manifestation', (e) => e.title],
      ['Type', (e) => e.type],
      ['Statut', (e) => e.status],
      ['Début', (e) => e.startDate],
      ['Fin', (e) => e.endDate],
      ['Faculté', (e) => e.faculty],
      ['Structure organisatrice', (e) => e.laboratory],
      ['Inscrits', (e) => e.registrations],
      ['Confirmés', (e) => e.confirmed],
      ['Présents', (e) => e.present],
    ]
    if (data.scope.scientific) cols.push(['Soumissions', (e) => e.submissions], ['Acceptées', (e) => e.accepted])
    if (data.scope.financial) cols.push(['Budget demandé (DA)', (e) => e.budgetRequested], ['Budget alloué (DA)', (e) => e.budgetAllocated ?? ''], ['Recettes (DA)', (e) => e.revenue])
    const lines = [cols.map(([h]) => esc(h)).join(';'), ...data.events.map((e) => cols.map(([, f]) => esc(f(e))).join(';'))]
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', contentDisposition(`tableau-de-bord-${data.year ?? 'toutes-annees'}.csv`))
    res.send('﻿' + lines.join('\r\n'))
  },
)

const targetBody = z.object({
  events: z.number().int().min(0).max(10_000),
  participants: z.number().int().min(0).max(1_000_000),
  submissions: z.number().int().min(0).max(100_000),
  budgetEnvelope: z.number().min(0).max(1e12),
})

route(
  dashboardRouter,
  '/dashboard',
  { method: 'get', path: '/targets/:year', tags: ['Tableau de bord'], summary: 'Objectifs annuels (lecture : personnes ayant accès au tableau de bord)', auth: true },
  async ({ auth, params }) => {
    const scope = await dashboardScope(auth)
    const t = await prisma.dashboardTarget.findUnique({ where: { year: Number(params.year) || 0 } })
    if (!t) return { year: Number(params.year), events: 0, participants: 0, submissions: 0, budgetEnvelope: scope.financial ? 0 : null, canManage: scope.canManage }
    return { year: t.year, events: t.events, participants: t.participants, submissions: t.submissions, budgetEnvelope: scope.financial ? Number(t.budgetEnvelope) : null, canManage: scope.canManage, updatedAt: t.updatedAt.toISOString() }
  },
)

route(
  dashboardRouter,
  '/dashboard',
  { method: 'put', path: '/targets/:year', tags: ['Tableau de bord'], summary: 'Définir les objectifs annuels — réservé au Rectorat (N3) et à l’administrateur', auth: true, body: targetBody },
  async ({ auth, params, body, req }) => {
    // Gestion : rôle vérifié en base (session), quel que soit l'espace affiché.
    if (!hasRole(auth, 'RECTORATE')) throw forbidden('Seuls le Rectorat (N3) et l’administrateur gèrent le tableau de bord.')
    const year = Number(params.year)
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw badRequest('Année invalide.')
    const t = await prisma.dashboardTarget.upsert({
      where: { year },
      update: { ...body, updatedById: auth.user.id },
      create: { year, ...body, updatedById: auth.user.id },
    })
    await audit({ actorId: auth.user.id, action: 'dashboard.targets', entity: 'dashboard', entityId: String(year), metadata: body, ip: req.ip })
    return { year: t.year, events: t.events, participants: t.participants, submissions: t.submissions, budgetEnvelope: Number(t.budgetEnvelope), canManage: true, updatedAt: t.updatedAt.toISOString() }
  },
)

// ───────── Tableau de bord du président du comité (CO-06) ─────────

/** Manifestations dont l'utilisateur pilote le comité : présidence, ou organisation (A2 / N4), ou administrateur. */
async function committeeEvents(auth: AuthContext) {
  const presided = await prisma.committeeMember.findMany({ where: { userId: auth.user.id, role: 'PRESIDENT' }, select: { eventId: true } })
  const candidates = await prisma.event.findMany({
    where: { status: 'APPROVED', OR: [{ id: { in: presided.map((p) => p.eventId) } }, { organizerId: auth.user.id }, ...(auth.roles.has('ADMIN') ? [{}] : []), { laboratoryId: { in: auth.scopes.filter((s) => s.role === 'LAB_DIRECTOR').map((s) => s.laboratoryId).filter((x): x is string => !!x) } }] },
    select: { id: true, title: true, slug: true, organizerId: true, laboratoryId: true, facultyId: true, departmentId: true, status: true, reviewDeadline: true },
    orderBy: { startDate: 'asc' },
  })
  const presidedIds = new Set(presided.map((p) => p.eventId))
  return candidates.filter((e) => presidedIds.has(e.id) || canManageEvent(auth, e))
}

const isLate = (a: { status: string; dueAt: Date | null }, deadline: Date | null, now: Date) => {
  const due = a.dueAt ?? deadline
  return a.status === 'ASSIGNED' && !!due && due < now
}

route(
  dashboardRouter,
  '/dashboard',
  {
    method: 'get',
    path: '/committee',
    tags: ['Tableau de bord'],
    summary: 'Tableau de bord du président (CO-06) : avancement des évaluations, notes, décisions, évaluateurs en retard (sans identité des auteurs ni des évaluateurs)',
    auth: true,
  },
  async ({ auth }) => {
    const events = await committeeEvents(auth)
    if (!events.length) throw forbidden('Réservé au président du comité scientifique et aux organisateurs de la manifestation.')
    const now = new Date()
    const subs = await prisma.submission.findMany({
      where: { eventId: { in: events.map((e) => e.id) }, status: { not: 'WITHDRAWN' } },
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        eventId: true,
        theme: { select: { name: true } },
        assignments: { where: { status: { not: 'DECLINED' } }, select: { anonLabel: true, status: true, dueAt: true, remindedAt: true, evaluation: { select: { overallScore: true, recommendation: true } } } },
      },
      orderBy: { number: 'asc' },
    })
    return {
      generatedAt: now.toISOString(),
      events: events.map((e) => {
        const list = subs.filter((s) => s.eventId === e.id)
        const rows = list.map((s) => {
          const scores = s.assignments.map((a) => a.evaluation?.overallScore).filter((x) => x != null).map(Number)
          return {
            id: s.id,
            number: s.number,
            title: s.title,
            theme: s.theme.name,
            status: s.status,
            assigned: s.assignments.length,
            done: s.assignments.filter((a) => a.status === 'SUBMITTED').length,
            averageScore: scores.length ? Math.round((scores.reduce((x, y) => x + y, 0) / scores.length) * 100) / 100 : null,
            recommendations: s.assignments.filter((a) => a.evaluation).map((a) => ({ label: a.anonLabel, score: Number(a.evaluation!.overallScore), recommendation: a.evaluation!.recommendation })),
            late: s.assignments.filter((a) => isLate(a, e.reviewDeadline, now)).map((a) => ({ label: a.anonLabel, dueAt: (a.dueAt ?? e.reviewDeadline)!.toISOString(), remindedAt: a.remindedAt?.toISOString() ?? null })),
          }
        })
        const assigned = rows.reduce((x, r) => x + r.assigned, 0)
        const done = rows.reduce((x, r) => x + r.done, 0)
        return {
          id: e.id,
          title: e.title,
          slug: e.slug,
          reviewDeadline: e.reviewDeadline?.toISOString() ?? null,
          progress: { submissions: rows.length, assigned, done, rate: pct(done, assigned), late: rows.reduce((x, r) => x + r.late.length, 0), decided: rows.filter((r) => ['ACCEPTED', 'REJECTED', 'MINOR_REVISION', 'REVISED'].includes(r.status)).length },
          submissions: rows,
        }
      }),
    }
  },
)

route(
  dashboardRouter,
  '/dashboard',
  { method: 'post', path: '/committee/:eventId/remind', tags: ['Tableau de bord'], summary: 'Relancer les évaluateurs en retard (CO-06) — président du comité ou organisateur ; au plus une relance par évaluation et par 24 h', auth: true },
  async ({ auth, params, req }) => {
    const events = await committeeEvents(auth)
    const ev = events.find((e) => e.id === params.eventId)
    if (!ev) {
      if (!(await prisma.event.findUnique({ where: { id: params.eventId }, select: { id: true } }))) throw notFound('Manifestation introuvable.')
      throw forbidden('Seuls le président du comité et l’organisateur relancent les évaluateurs.')
    }
    const now = new Date()
    const assignments = await prisma.evaluatorAssignment.findMany({
      where: { status: 'ASSIGNED', submission: { eventId: ev.id, status: { not: 'WITHDRAWN' } } },
      select: { id: true, evaluatorId: true, status: true, dueAt: true, remindedAt: true, submission: { select: { number: true } } },
    })
    const late = assignments.filter((a) => isLate(a, ev.reviewDeadline, now))
    const due = late.filter((a) => !a.remindedAt || now.getTime() - a.remindedAt.getTime() > 86400_000)
    for (const a of due) {
      await notify({
        userId: a.evaluatorId,
        type: 'evaluation.reminder',
        title: `Relance : évaluation en retard — ${a.submission.number}`,
        body: `Le président du comité vous rappelle que l’évaluation de la soumission anonymisée ${a.submission.number} (${ev.title}) était attendue pour le ${(a.dueAt ?? ev.reviewDeadline)!.toISOString().slice(0, 10)}.`,
        href: '/espace/evaluations',
      })
      await prisma.evaluatorAssignment.update({ where: { id: a.id }, data: { remindedAt: now } })
    }
    await audit({ actorId: auth.user.id, action: 'committee.remind', entity: 'event', entityId: ev.id, metadata: { late: late.length, reminded: due.length }, ip: req.ip })
    return { late: late.length, reminded: due.length, skipped: late.length - due.length }
  },
)
