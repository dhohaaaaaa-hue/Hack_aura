import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import type { CurrentUser } from '../lib/auth.js'
import { forbidden } from '../lib/errors.js'
import { fullName, num } from '../lib/format.js'
import { route } from '../lib/http.js'
import type { Prisma } from '../generated/prisma/client.js'
import { TYPE_LABELS } from './events.js'

/**
 * Tableau de bord de pilotage (N1 département, N2 faculté, N3 rectorat) : événements, enseignants
 * organisateurs, validations (avis et décisions), inscriptions dont celles des étudiants, présence,
 * recettes et historique. Chaque niveau ne voit que son périmètre, calculé côté serveur.
 */
export const dashboardRouter = Router()

const STATUS_LABELS = { DRAFT: 'Brouillon', PENDING_N2: 'En attente du doyen (N2)', PENDING_N3: 'En attente du rectorat (N3)', APPROVED: 'Validé', REJECTED: 'Refusé' } as const
const ACTION_LABELS: Record<string, string> = {
  'event.created': 'Dossier créé',
  'event.updated': 'Dossier modifié',
  'event.submitted': 'Dossier soumis',
  'event.n2.approved': 'Avis favorable du doyen (N2)',
  'event.n2.rejected': 'Refus du doyen (N2)',
  'event.n3.approved': 'Validation du rectorat (N3)',
  'event.n3.rejected': 'Refus du rectorat (N3)',
  'registration.created': 'Inscription',
  'payment.succeeded': 'Paiement confirmé',
  'payment.failed': 'Paiement échoué',
  'checkin.recorded': 'Présence enregistrée',
  'certificates.issued': 'Attestations délivrées',
  'submission.created': 'Communication soumise',
  'submission.decided': 'Décision du comité',
  'assignment.auto': 'Évaluateurs affectés',
  'committee.added': 'Membre ajouté au comité',
  'committee.removed': 'Membre retiré du comité',
  'evaluation.submitted': 'Évaluation rendue',
  'evaluation.reminded': 'Relance des évaluateurs',
  'registrations.exported': 'Export de la liste des inscrits',
}

export function dashboardScope(u: CurrentUser, facultyId?: string): { where: Prisma.EventWhereInput; label: string } {
  switch (u.profile) {
    case 'N1_DEPARTMENT':
      return { where: { departmentId: u.departmentId ?? '-' }, label: 'département' }
    case 'N2_FACULTY':
      return { where: { facultyId: u.facultyId ?? '-' }, label: 'faculté' }
    case 'N3_RECTORATE':
    case 'ADMIN':
      return { where: facultyId ? { facultyId } : {}, label: facultyId ? 'faculté' : 'université' }
  }
  throw forbidden('Le tableau de bord est réservé au département (N1), au doyen (N2) et au rectorat (N3).')
}

const monthKey = (d: Date) => d.toISOString().slice(0, 7)

route(
  dashboardRouter,
  { method: 'get', path: '/dashboard', tag: 'Tableau de bord', summary: 'Pilotage N1 / N2 / N3 : indicateurs, événements, enseignants, validations, inscriptions, historique', auth: true, query: z.object({ facultyId: z.string().max(40).optional() }) },
  async ({ user, query }) => {
    const scope = dashboardScope(user, query.facultyId)
    const events = await prisma.event.findMany({
      where: scope.where,
      include: {
        organizer: { select: { id: true, firstName: true, lastName: true, profile: true } },
        faculty: { select: { id: true, name: true } },
        department: { select: { name: true } },
        laboratory: { select: { code: true } },
        registrations: { select: { status: true, amount: true, checkedInAt: true, category: true, createdAt: true, userId: true } },
        submissions: { select: { status: true } },
      },
      orderBy: { startDate: 'desc' },
    })
    const ids = events.map((e) => e.id)
    const regs = events.flatMap((e) => e.registrations)
    const paid = regs.filter((r) => r.status === 'PAID')
    const subs = events.flatMap((e) => e.submissions)
    const decided = subs.filter((s) => ['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(s.status))

    // Inscriptions par mois (6 derniers mois, mois vides compris).
    const months: string[] = []
    const now = new Date()
    for (let i = 5; i >= 0; i--) months.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))))
    const perMonth = months.map((m) => ({ month: m, registrations: regs.filter((r) => monthKey(r.createdAt) === m).length, paid: paid.filter((r) => monthKey(r.createdAt) === m).length }))

    // Enseignants et directeurs de laboratoire organisateurs.
    const teachers = new Map<string, { name: string; profile: string; events: number; approved: number; registrations: number }>()
    for (const e of events) {
      const t = teachers.get(e.organizer.id) ?? { name: fullName(e.organizer), profile: e.organizer.profile, events: 0, approved: 0, registrations: 0 }
      t.events++
      if (e.status === 'APPROVED') t.approved++
      t.registrations += e.registrations.length
      teachers.set(e.organizer.id, t)
    }

    const [validations, studentRegs, history, faculties] = await Promise.all([
      prisma.validation.findMany({ where: { eventId: { in: ids } }, include: { actor: { select: { firstName: true, lastName: true } }, event: { select: { id: true, title: true } } }, orderBy: { createdAt: 'desc' }, take: 20 }),
      prisma.registration.findMany({
        where: { eventId: { in: ids }, OR: [{ category: 'STUDENT' }, { user: { profile: 'A1_STUDENT' } }] },
        include: { event: { select: { title: true } } },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
      prisma.activityLog.findMany({ where: { entity: 'event', entityId: { in: ids } }, include: { actor: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: 'desc' }, take: 25 }),
      ['N3_RECTORATE', 'ADMIN'].includes(user.profile) ? prisma.faculty.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }) : Promise.resolve([]),
    ])
    const titles = new Map(events.map((e) => [e.id, e.title]))
    const count = <K extends string>(keys: readonly K[], pick: (e: (typeof events)[number]) => K) => keys.map((k) => ({ key: k, count: events.filter((e) => pick(e) === k).length }))

    return {
      scope: scope.label,
      faculties,
      kpis: {
        events: events.length,
        approved: events.filter((e) => e.status === 'APPROVED').length,
        pending: events.filter((e) => e.status === 'PENDING_N2' || e.status === 'PENDING_N3').length,
        registrations: regs.length,
        paid: paid.length,
        present: regs.filter((r) => r.checkedInAt).length,
        revenue: paid.reduce((s, r) => s + (num(r.amount) ?? 0), 0),
        students: regs.filter((r) => r.category === 'STUDENT').length,
        submissions: subs.length,
        accepted: subs.filter((s) => s.status === 'ACCEPTED').length,
        decided: decided.length,
        budgetEstimated: events.reduce((s, e) => s + (num(e.budgetEstimated) ?? 0), 0),
        budgetAllocated: events.reduce((s, e) => s + (num(e.budgetAllocated) ?? 0), 0),
      },
      byStatus: count(['DRAFT', 'PENDING_N2', 'PENDING_N3', 'APPROVED', 'REJECTED'] as const, (e) => e.status).map((x) => ({ ...x, label: STATUS_LABELS[x.key] })),
      byType: count(Object.keys(TYPE_LABELS) as Array<keyof typeof TYPE_LABELS>, (e) => e.type).map((x) => ({ ...x, label: TYPE_LABELS[x.key] })),
      perMonth,
      events: events.map((e) => ({
        id: e.id,
        title: e.title,
        type: TYPE_LABELS[e.type],
        status: e.status,
        statusLabel: STATUS_LABELS[e.status],
        startDate: e.startDate,
        faculty: e.faculty.name,
        department: e.department?.name ?? null,
        laboratory: e.laboratory?.code ?? null,
        organizer: fullName(e.organizer),
        budgetEstimated: num(e.budgetEstimated),
        budgetAllocated: num(e.budgetAllocated),
        registrations: e.registrations.length,
        paid: e.registrations.filter((r) => r.status === 'PAID').length,
        present: e.registrations.filter((r) => r.checkedInAt).length,
        students: e.registrations.filter((r) => r.category === 'STUDENT').length,
        submissions: e.submissions.length,
      })),
      teachers: [...teachers.values()].sort((a, b) => b.events - a.events),
      validations: validations.map((v) => ({ at: v.createdAt, level: v.level, decision: v.decision, opinion: v.opinion, actor: v.actor ? fullName(v.actor) : '—', event: v.event.title, eventId: v.event.id, budgetAllocated: num(v.budgetAllocated), budgetCode: v.budgetCode })),
      studentRegistrations: studentRegs.map((r) => ({ name: fullName(r), institution: r.institution, event: r.event.title, status: r.status, at: r.createdAt, present: !!r.checkedInAt })),
      history: history.map((h) => ({ at: h.createdAt, action: ACTION_LABELS[h.action] ?? h.action, actor: h.actor ? fullName(h.actor) : 'Système', event: titles.get(h.entityId) ?? '' })),
    }
  },
)
