/**
 * Tableau de bord de pilotage (application séparée, servie sous /dashboard).
 *
 * Accès (CDC Hackathon R6, § 3) — réservé aux profils de pilotage : chef de département, doyen, Rectorat (et administrateur),
 * toujours calculé par le serveur à partir de la session :
 *  - Rectorat et administrateur : toute l'université ; seuls à GÉRER les objectifs annuels.
 *  - Faculté (doyen) : sa faculté.   - Département (chef de département) : son département, en lecture seule.
 *  - Les autres profils (organisateur, directeur de laboratoire, comité, ATS, auteurs, participants) : 403 ; ils travaillent dans leur espace.
 * Contenu : indicateurs, inscriptions détaillées (étudiants compris) et tarifs négociés, enseignants organisateurs,
 * historique complet (validations, décisions, inscriptions, paiements, présences, attestations), rapport final (PO-04).
 * Tableau de bord du président (CO-06) : routes /dashboard/committee, utilisées par l'espace Comité de la plateforme.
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
import { categoryLabel, eventTypeLabel, recommendationUi } from '../common/serializers.js'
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
    default:
      break
  }
  throw forbidden('Le tableau de bord est réservé au chef de département, au doyen et au Rectorat. Les organisateurs, le comité et l’ATS travaillent dans leur espace de la plateforme.')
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
  PENDING_LAB_OPINION: 'attente_avis',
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
    /** PO-04 : rapport final transmis au doyen et au Rectorat (et à l'organisateur) une fois la manifestation terminée */
    finalReport: phase === 'terminee' && ['university', 'faculty'].includes(scope.level),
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

  // Délais du circuit de validation : soumission → décision du doyen → validation du Rectorat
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
        .map((e) => ({ id: e.id, title: e.title, since: (e.validations.at(-1)?.createdAt ?? e.updatedAt).toISOString(), level: pendingStatus === 'PENDING_N2' ? 'Décision du doyen' : 'Validation finale du Rectorat' }))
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
    summary: 'Indicateurs de pilotage, calculés dans le périmètre de l’espace actif (Rectorat : université ; Doyen : faculté ; chef de département : département ; directeur de laboratoire : laboratoire ; organisateur : ses manifestations ; ATS : présences)',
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
  { method: 'put', path: '/targets/:year', tags: ['Tableau de bord'], summary: 'Définir les objectifs annuels — réservé au Rectorat et à l’administrateur', auth: true, body: targetBody },
  async ({ auth, params, body, req }) => {
    // Gestion : rôle vérifié en base (session), quel que soit l'espace affiché.
    if (!hasRole(auth, 'RECTORATE')) throw forbidden('Seuls le Rectorat et l’administrateur gèrent le tableau de bord.')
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

/** Manifestations dont l'utilisateur pilote le comité : présidence, ou organisation (organisateur / directeur de laboratoire), ou administrateur. */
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

// ───────── Détail pour chef de département / doyen / Rectorat : inscriptions, enseignants, historique ─────────

const scoped = async (auth: AuthContext, q: { year?: number; eventId?: string }) => {
  const scope = await dashboardScope(auth)
  const and: Prisma.EventWhereInput[] = [scope.where]
  if (q.year) and.push({ startDate: { gte: new Date(Date.UTC(q.year, 0, 1)), lt: new Date(Date.UTC(q.year + 1, 0, 1)) } })
  if (q.eventId) and.push({ id: q.eventId })
  return { scope, eventWhere: { AND: and } as Prisma.EventWhereInput }
}

const statusRegLabel = { PENDING_PAYMENT: 'En attente de paiement', CONFIRMED: 'Confirmée', CANCELLED: 'Annulée' } as const

const regQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  eventId: z.string().max(40).optional(),
  category: z.enum(['PRESENTER', 'LISTENER', 'STUDENT', 'STAFF']).optional(),
  status: z.enum(['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED']).optional(),
  students: z.enum(['1']).optional(),
  negotiated: z.enum(['1']).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
})

async function registrationRows(auth: AuthContext, q: z.infer<typeof regQuery>, all = false) {
  const { scope, eventWhere } = await scoped(auth, q)
  const where: Prisma.RegistrationWhereInput = {
    event: eventWhere,
    ...(q.category ? { category: q.category } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.students ? { user: { role: 'STUDENT' } } : {}),
    ...(q.negotiated ? { NOT: { priceDelta: 0 } } : {}),
    ...(q.q
      ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }, { reference: { contains: q.q, mode: 'insensitive' } }, { institution: { contains: q.q, mode: 'insensitive' } }, { user: { matricule: { contains: q.q } } }] }
      : {}),
  }
  const pageSize = 50
  const [total, rows, agg] = await Promise.all([
    prisma.registration.count({ where }),
    prisma.registration.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: all ? 0 : (q.page - 1) * pageSize,
      take: all ? 5000 : pageSize,
      select: {
        id: true, reference: true, firstName: true, lastName: true, institution: true, category: true, basePrice: true, negotiatedPrice: true, priceDelta: true, amount: true, status: true, createdAt: true,
        user: { select: { role: true, matricule: true } },
        event: { select: { id: true, title: true, organizer: { select: { firstName: true, lastName: true, title: true } } } },
        payment: { select: { paidAt: true, provider: true } },
        transactions: { select: { status: true } },
        attendances: { select: { id: true } },
        documents: { where: { kind: 'CERTIFICATE', revokedAt: null }, select: { id: true } },
      },
    }),
    prisma.registration.findMany({ where: { event: eventWhere, status: { not: 'CANCELLED' } }, select: { category: true, basePrice: true, negotiatedPrice: true, priceDelta: true, user: { select: { role: true } } } }),
  ])
  const negotiated = agg.filter((r) => Number(r.priceDelta) !== 0)
  const byCat = new Map<string, { label: string; count: number; negotiated: number; deltaSum: number; base: number; paid: number }>()
  for (const r of agg) {
    const k = categoryLabel[r.category]
    const c = byCat.get(k) ?? { label: k, count: 0, negotiated: 0, deltaSum: 0, base: 0, paid: 0 }
    c.count++
    c.base += Number(r.basePrice)
    c.paid += Number(r.negotiatedPrice)
    if (Number(r.priceDelta) !== 0) {
      c.negotiated++
      c.deltaSum += Number(r.priceDelta)
    }
    byCat.set(k, c)
  }
  const deltas = negotiated.map((r) => Number(r.priceDelta))
  return {
    scope: { level: scope.level, label: scope.label, role: scope.role, financial: scope.financial },
    total,
    page: q.page,
    pageSize,
    negotiation: {
      registrations: agg.length,
      students: agg.filter((r) => r.user?.role === 'STUDENT').length,
      negotiated: negotiated.length,
      rate: pct(negotiated.length, agg.length),
      discounts: deltas.filter((d) => d < 0).length,
      increases: deltas.filter((d) => d > 0).length,
      totalDelta: deltas.reduce((a, b) => a + b, 0),
      averageDelta: avg(deltas),
      byCategory: [...byCat.values()].map((c) => ({ label: c.label, count: c.count, negotiated: c.negotiated, totalDelta: c.deltaSum, base: c.base, negotiatedTotal: c.paid })),
    },
    rows: rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      name: `${r.firstName} ${r.lastName}`,
      student: r.user?.role === 'STUDENT',
      matricule: r.user?.role === 'STUDENT' ? r.user.matricule : null,
      institution: r.institution,
      event: r.event.title,
      eventId: r.event.id,
      organizer: [r.event.organizer.title, r.event.organizer.firstName, r.event.organizer.lastName].filter(Boolean).join(' '),
      category: categoryLabel[r.category],
      basePrice: Number(r.basePrice),
      negotiatedPrice: Number(r.negotiatedPrice),
      priceDelta: Number(r.priceDelta),
      status: statusRegLabel[r.status],
      paid: !!r.payment,
      failedPayments: r.transactions.filter((t) => t.status === 'FAILED').length,
      present: r.attendances.length > 0,
      certificate: r.documents.length > 0,
      createdAt: r.createdAt.toISOString(),
    })),
  }
}

route(
  dashboardRouter,
  '/dashboard',
  { method: 'get', path: '/registrations', tags: ['Tableau de bord'], summary: 'Inscriptions détaillées du périmètre (chef de département, doyen, Rectorat) : participant, étudiant/matricule, catégorie, tarif de base et négocié, paiement, présence, attestation', auth: true, query: regQuery },
  async ({ auth, query: q }) => registrationRows(auth, q),
)

const csvCell = (v: unknown) => {
  const s = String(v ?? '')
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
}

route(
  dashboardRouter,
  '/dashboard',
  { method: 'get', path: '/registrations.csv', tags: ['Tableau de bord'], summary: 'Export CSV des inscriptions du périmètre', auth: true, produces: 'csv', query: regQuery },
  async ({ auth, query: q, res }) => {
    const data = await registrationRows(auth, q, true)
    const head = ['Référence', 'Participant', 'Étudiant', 'Matricule', 'Établissement', 'Manifestation', 'Organisateur', 'Catégorie', 'Tarif de base (DA)', 'Tarif négocié (DA)', 'Écart (DA)', 'Statut', 'Payé', 'Échecs de paiement', 'Présent', 'Attestation', 'Inscrit le']
    const lines = [head.map(csvCell).join(';'), ...data.rows.map((r) => [r.reference, r.name, r.student ? 'oui' : 'non', r.matricule ?? '', r.institution, r.event, r.organizer, r.category, r.basePrice, r.negotiatedPrice, r.priceDelta, r.status, r.paid ? 'oui' : 'non', r.failedPayments, r.present ? 'oui' : 'non', r.certificate ? 'oui' : 'non', r.createdAt.slice(0, 10)].map(csvCell).join(';'))]
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', contentDisposition('inscriptions.csv'))
    res.send('\ufeff' + lines.join('\r\n'))
  },
)

route(
  dashboardRouter,
  '/dashboard',
  { method: 'get', path: '/organizers', tags: ['Tableau de bord'], summary: 'Enseignants organisateurs du périmètre : manifestations proposées et inscriptions de chacune', auth: true, query },
  async ({ auth, query: q }) => {
    const { eventWhere } = await scoped(auth, q)
    const events = await prisma.event.findMany({
      where: eventWhere,
      orderBy: { startDate: 'desc' },
      select: {
        id: true, title: true, status: true, startDate: true, type: true,
        organizer: { select: { id: true, firstName: true, lastName: true, title: true, position: true, laboratory: { select: { acronym: true } } } },
        registrations: { select: { status: true, priceDelta: true, attendances: { select: { id: true } }, payment: { select: { amount: true } }, user: { select: { role: true } } } },
      },
    })
    const people = new Map<string, { id: string; name: string; position: string; laboratory: string; events: Array<Record<string, unknown>>; totals: { events: number; approved: number; registrations: number; students: number; present: number; negotiated: number; revenue: number } }>()
    for (const e of events) {
      const o = e.organizer
      const p = people.get(o.id) ?? { id: o.id, name: [o.title, o.firstName, o.lastName].filter(Boolean).join(' '), position: o.position ?? '', laboratory: o.laboratory?.acronym ?? '', events: [], totals: { events: 0, approved: 0, registrations: 0, students: 0, present: 0, negotiated: 0, revenue: 0 } }
      const regs = e.registrations.filter((r) => r.status !== 'CANCELLED')
      const row = {
        id: e.id,
        title: e.title,
        type: eventTypeLabel[e.type],
        status: statusKey[e.status],
        startDate: e.startDate.toISOString().slice(0, 10),
        registrations: regs.length,
        students: regs.filter((r) => r.user?.role === 'STUDENT').length,
        confirmed: regs.filter((r) => r.status === 'CONFIRMED').length,
        present: regs.filter((r) => r.attendances.length).length,
        negotiated: regs.filter((r) => Number(r.priceDelta) !== 0).length,
        revenue: regs.reduce((s, r) => s + Number(r.payment?.amount ?? 0), 0),
      }
      p.events.push(row)
      p.totals.events++
      if (e.status === 'APPROVED') p.totals.approved++
      p.totals.registrations += row.registrations
      p.totals.students += row.students
      p.totals.present += row.present
      p.totals.negotiated += row.negotiated
      p.totals.revenue += row.revenue
      people.set(o.id, p)
    }
    return { organizers: [...people.values()].sort((a, b) => b.totals.events - a.totals.events || a.name.localeCompare(b.name)) }
  },
)

const historyQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  eventId: z.string().max(40).optional(),
  type: z.enum(['validation', 'decision', 'registration', 'payment', 'attendance', 'certificate']).optional(),
  page: z.coerce.number().int().min(1).max(200).default(1),
})

const valLabel: Record<string, string> = { CREATE: 'Création du dossier', SUBMIT: 'Dossier soumis', APPROVE: 'Validation', REJECT: 'Refus', REQUEST_CHANGES: 'Corrections demandées', OPINION: 'Avis consultatif' }
const levelLabel: Record<string, string> = { ORGANIZER: 'Organisateur', N4_LAB: 'Directeur de laboratoire', N1_DEPARTMENT: 'Chef de département', N2_FACULTY: 'Doyen', N3_RECTORATE: 'Rectorat' }
const who = (u: { title?: string | null; firstName: string; lastName: string } | null | undefined) => (u ? [u.title, u.firstName, u.lastName].filter(Boolean).join(' ') : '')

route(
  dashboardRouter,
  '/dashboard',
  { method: 'get', path: '/history', tags: ['Tableau de bord'], summary: 'Historique horodaté du périmètre : validations du doyen et du Rectorat, décisions sur les soumissions, inscriptions, paiements, présences, attestations', auth: true, query: historyQuery },
  async ({ auth, query: q }) => {
    const { eventWhere } = await scoped(auth, q)
    const LIMIT = 400
    const want = (t: string) => !q.type || q.type === t
    const ev = { select: { id: true, title: true } }
    const [vals, decs, regs, txs, atts, certs] = await Promise.all([
      want('validation') ? prisma.eventValidation.findMany({ where: { event: eventWhere }, orderBy: { createdAt: 'desc' }, take: LIMIT, include: { event: ev, actor: { select: { title: true, firstName: true, lastName: true } } } }) : [],
      want('decision') ? prisma.submissionDecision.findMany({ where: { submission: { event: eventWhere } }, orderBy: { createdAt: 'desc' }, take: LIMIT, include: { submission: { select: { number: true, event: ev } }, decidedBy: { select: { title: true, firstName: true, lastName: true } } } }) : [],
      want('registration') ? prisma.registration.findMany({ where: { event: eventWhere }, orderBy: { createdAt: 'desc' }, take: LIMIT, select: { createdAt: true, reference: true, firstName: true, lastName: true, category: true, basePrice: true, negotiatedPrice: true, priceDelta: true, user: { select: { role: true } }, event: ev } }) : [],
      want('payment') ? prisma.paymentTransaction.findMany({ where: { registration: { event: eventWhere }, status: { in: ['SUCCEEDED', 'FAILED'] } }, orderBy: { createdAt: 'desc' }, take: LIMIT, select: { createdAt: true, completedAt: true, reference: true, status: true, amount: true, provider: true, failureReason: true, registration: { select: { firstName: true, lastName: true, event: ev } } } }) : [],
      want('attendance') ? prisma.attendance.findMany({ where: { registration: { event: eventWhere } }, orderBy: { checkedInAt: 'desc' }, take: LIMIT, select: { checkedInAt: true, method: true, registration: { select: { firstName: true, lastName: true, event: ev } }, checkedBy: { select: { title: true, firstName: true, lastName: true } } } }) : [],
      want('certificate') ? prisma.generatedDocument.findMany({ where: { event: eventWhere, kind: 'CERTIFICATE' }, orderBy: { issuedAt: 'desc' }, take: LIMIT, select: { issuedAt: true, verificationCode: true, revokedAt: true, registration: { select: { firstName: true, lastName: true } }, event: ev } }) : [],
    ])
    type Item = { at: string; type: string; event: string; eventId: string; title: string; detail: string; actor: string }
    const items: Item[] = [
      ...vals.map((v) => ({ at: v.createdAt.toISOString(), type: 'validation', event: v.event.title, eventId: v.event.id, title: `${valLabel[v.action] ?? v.action} — ${levelLabel[v.level] ?? v.level}`, detail: [v.comment, v.budgetAllocated != null ? `Budget alloué : ${Number(v.budgetAllocated)} DA` : '', v.budgetCode ? `Code budgétaire : ${v.budgetCode}` : ''].filter(Boolean).join(' · '), actor: who(v.actor) })),
      ...decs.map((d) => ({ at: d.createdAt.toISOString(), type: 'decision', event: d.submission.event.title, eventId: d.submission.event.id, title: `Décision sur ${d.submission.number} : ${recommendationUi[d.decision]}`, detail: '', actor: who(d.decidedBy) })),
      ...regs.map((r) => ({ at: r.createdAt.toISOString(), type: 'registration', event: r.event.title, eventId: r.event.id, title: `Inscription ${r.reference} — ${r.firstName} ${r.lastName}${r.user?.role === 'STUDENT' ? ' (étudiant)' : ''}`, detail: `${categoryLabel[r.category]} · tarif ${Number(r.negotiatedPrice)} DA${Number(r.priceDelta) ? ` (base ${Number(r.basePrice)} DA, écart ${Number(r.priceDelta) > 0 ? '+' : ''}${Number(r.priceDelta)} DA)` : ''}`, actor: '' })),
      ...txs.map((t) => ({ at: (t.completedAt ?? t.createdAt).toISOString(), type: 'payment', event: t.registration.event.title, eventId: t.registration.event.id, title: `Paiement ${t.status === 'SUCCEEDED' ? 'réussi' : 'échoué'} — ${t.registration.firstName} ${t.registration.lastName}`, detail: `${Number(t.amount)} DA · ${t.provider} · ${t.reference}${t.failureReason ? ` · ${t.failureReason}` : ''}`, actor: '' })),
      ...atts.map((a) => ({ at: a.checkedInAt.toISOString(), type: 'attendance', event: a.registration.event.title, eventId: a.registration.event.id, title: `Présence — ${a.registration.firstName} ${a.registration.lastName}`, detail: a.method === 'QR' ? 'Badge scanné' : 'Saisie manuelle', actor: who(a.checkedBy) })),
      ...certs.map((c) => ({ at: c.issuedAt.toISOString(), type: 'certificate', event: c.event.title, eventId: c.event.id, title: `Attestation délivrée — ${c.registration ? `${c.registration.firstName} ${c.registration.lastName}` : ''}`, detail: `Code ${c.verificationCode}${c.revokedAt ? ' · révoquée' : ''}`, actor: '' })),
    ].sort((a, b) => b.at.localeCompare(a.at))
    const pageSize = 50
    return { total: items.length, page: q.page, pageSize, items: items.slice((q.page - 1) * pageSize, q.page * pageSize) }
  },
)
