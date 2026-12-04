import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { config } from '../config.js'
import { prisma, type Db } from '../db.js'
import type { CurrentUser } from '../lib/auth.js'
import { planAssignments, type Paper, type Reviewer } from '../lib/assignment.js'
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../lib/errors.js'
import { fullName, num } from '../lib/format.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { anonymizePdf } from '../lib/pdf.js'
import { canManage } from '../lib/rbac.js'
import { isPdf, saveFile, signFile } from '../lib/storage.js'
import type { Prisma } from '../generated/prisma/client.js'
import { cfpIsOpen } from './public.js'

/** M3 — appel à communications, soumissions, double aveugle (CO-01 à CO-04). */
export const submissionsRouter = Router()

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 } })

export const STATUS_LABELS = { SUBMITTED: 'Soumise', UNDER_REVIEW: 'En évaluation', ACCEPTED: 'Acceptée', REJECTED: 'Refusée', MINOR_REVISION: 'Révision mineure' } as const

export const submissionInclude = {
  event: { include: { criteria: { orderBy: { position: 'asc' } }, committee: true } },
  theme: true,
  authors: { orderBy: { position: 'asc' } },
  files: { orderBy: { version: 'desc' } },
  submitter: { select: { id: true, firstName: true, lastName: true, email: true } },
  assignments: {
    orderBy: { label: 'asc' },
    include: { evaluator: { select: { id: true, firstName: true, lastName: true, institution: { select: { name: true } } } }, evaluation: { include: { scores: true } } },
  },
} satisfies Prisma.SubmissionInclude

type FullSubmission = Prisma.SubmissionGetPayload<{ include: typeof submissionInclude }>
export type Relation = 'author' | 'committee' | 'evaluator'

export async function loadSubmission(id: string) {
  const s = await prisma.submission.findUnique({ where: { id }, include: submissionInclude })
  if (!s) throw notFound('Soumission introuvable.')
  return s
}

export const isPresident = (user: CurrentUser, ev: { committee: Array<{ userId: string; role: string }> }) => ev.committee.some((m) => m.userId === user.id && m.role === 'PRESIDENT')
export const isCommittee = (user: CurrentUser, ev: Parameters<typeof canManage>[1] & { committee: Array<{ userId: string; role: string }> }) => canManage(user, ev) || isPresident(user, ev)

/**
 * Relation entre l'utilisateur et la soumission. L'auteur passe en premier : un organisateur qui
 * soumet lui-même ne voit jamais l'identité de ses évaluateurs.
 */
export function relationTo(user: CurrentUser, s: FullSubmission): Relation | null {
  if (s.submitterId === user.id || s.authors.some((a) => a.email.toLowerCase() === user.email.toLowerCase())) return 'author'
  if (isCommittee(user, s.event)) return 'committee'
  if (s.assignments.some((a) => a.evaluatorId === user.id)) return 'evaluator'
  return null
}

const lateOf = (a: { status: string; dueAt: Date | null }, now = new Date()) => a.status === 'ASSIGNED' && !!a.dueAt && a.dueAt < now

function reviewDto(a: FullSubmission['assignments'][number], criteria: FullSubmission['event']['criteria'], withConfidential: boolean) {
  const e = a.evaluation
  return {
    label: a.label,
    status: a.status,
    total: e ? num(e.total) : null,
    recommendation: e?.recommendation ?? null,
    scores: e ? criteria.map((c) => ({ criterion: c.label, weight: c.weight, value: e.scores.find((x) => x.criterionId === c.id)?.value ?? null })) : [],
    commentToAuthors: e?.commentToAuthors ?? null,
    ...(withConfidential ? { commentToCommittee: e?.commentToCommittee ?? null } : {}),
    submittedAt: e?.submittedAt ?? null,
  }
}

/**
 * CO-04 — double aveugle appliqué ici, côté serveur : chaque relation reçoit une vue construite
 * champ par champ (jamais l'objet complet filtré après coup).
 */
export function serializeSubmission(s: FullSubmission, rel: Relation, user: CurrentUser) {
  const base = {
    id: s.id,
    number: s.number,
    title: s.title,
    abstract: s.abstract,
    keywords: s.keywords,
    theme: s.theme.name,
    version: s.version,
    event: { id: s.event.id, slug: s.event.slug, title: s.event.title },
    criteria: s.event.criteria.map((c) => ({ id: c.id, label: c.label, weight: c.weight })),
  }
  if (rel === 'evaluator') {
    const mine = s.assignments.find((a) => a.evaluatorId === user.id)!
    return {
      ...base,
      relation: rel,
      assignment: { id: mine.id, label: mine.label, status: mine.status, dueAt: mine.dueAt, late: lateOf(mine), evaluation: mine.evaluation ? reviewDto(mine, s.event.criteria, true) : null },
    }
  }
  const decided = ['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(s.status)
  const common = {
    ...base,
    status: s.status,
    statusLabel: STATUS_LABELS[s.status],
    createdAt: s.createdAt,
    decidedAt: s.decidedAt,
    decisionNote: decided ? s.decisionNote : null,
    authors: s.authors.map((a) => ({ fullName: a.fullName, email: a.email, affiliation: a.affiliation })),
    fileName: s.files[0]?.originalName ?? null,
    final: s.finalKey ? { name: s.finalName, at: s.finalAt } : null,
  }
  if (rel === 'author') {
    return {
      ...common,
      relation: rel,
      reviewProgress: { assigned: s.assignments.length, done: s.assignments.filter((a) => a.status === 'DONE').length },
      // CO-07 : rapport anonymisé, après la décision seulement, sans identité ni commentaire confidentiel.
      reviews: decided ? s.assignments.filter((a) => a.evaluation).map((a) => reviewDto(a, s.event.criteria, false)) : [],
    }
  }
  return {
    ...common,
    relation: rel,
    submitter: fullName(s.submitter),
    reviews: s.assignments.map((a) => ({ ...reviewDto(a, s.event.criteria, true), assignmentId: a.id, evaluator: fullName(a.evaluator), evaluatorInstitution: a.evaluator.institution.name, dueAt: a.dueAt, late: lateOf(a), remindedAt: a.remindedAt })),
    average: avg(s.assignments.map((a) => num(a.evaluation?.total)).filter((x): x is number => x !== null)),
  }
}

export const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null)

// ───────── CO-01 : configuration de l'appel ─────────

const cfpBody = z
  .object({
    open: z.boolean(),
    format: z.string().trim().min(5).max(500),
    submissionDeadline: z.coerce.date(),
    reviewDeadline: z.coerce.date(),
    notificationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    registrationDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    reviewersPerSubmission: z.coerce.number().int().min(1, 'Au moins 1 évaluateur.').max(5, '5 évaluateurs au maximum.'),
    criteria: z.array(z.object({ label: z.string().trim().min(2).max(120), weight: z.coerce.number().int().min(1).max(100) })).min(1).max(10),
    program: z.string().max(10000).optional(),
  })
  .refine((b) => b.reviewDeadline > b.submissionDeadline, { path: ['reviewDeadline'], message: 'La date limite d’évaluation doit suivre la date limite de soumission.' })
  .refine((b) => b.criteria.reduce((s, c) => s + c.weight, 0) === 100, { path: ['criteria'], message: 'La somme des poids des critères doit faire 100 %.' })

route(
  submissionsRouter,
  { method: 'put', path: '/events/:id/cfp', tag: 'M3 · Appel à communications', summary: 'Publier / configurer l’appel : dates, format, nombre d’évaluateurs, critères pondérés (somme 100 %)', auth: true, body: cfpBody },
  async ({ user, params, body }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id }, include: { criteria: { include: { _count: { select: { scores: true } } } } } })
    if (!ev) throw notFound()
    if (!canManage(user, ev)) throw forbidden()
    if (ev.status !== 'APPROVED') throw conflict('L’appel à communications s’ouvre après la validation du rectorat (N3).')
    const used = ev.criteria.some((c) => c._count.scores > 0)
    await prisma.$transaction(async (tx) => {
      await tx.event.update({
        where: { id: ev.id },
        data: {
          cfpOpen: body.open,
          submissionFormat: body.format,
          submissionDeadline: body.submissionDeadline,
          reviewDeadline: body.reviewDeadline,
          notificationDate: body.notificationDate ? new Date(body.notificationDate) : null,
          registrationDeadline: body.registrationDeadline ? new Date(body.registrationDeadline) : null,
          reviewersPerSubmission: body.reviewersPerSubmission,
          ...(body.program !== undefined ? { program: body.program } : {}),
        },
      })
      if (!used) {
        await tx.criterion.deleteMany({ where: { eventId: ev.id } })
        await tx.criterion.createMany({ data: body.criteria.map((c, position) => ({ ...c, position, eventId: ev.id })) })
      }
      await tx.assignment.updateMany({ where: { submission: { eventId: ev.id }, status: 'ASSIGNED' }, data: { dueAt: body.reviewDeadline } })
    })
    await log({ actorId: user.id, action: body.open ? 'cfp.published' : 'cfp.updated', entity: 'event', entityId: ev.id, data: { deadline: body.submissionDeadline.toISOString(), reviewers: body.reviewersPerSubmission } })
    return { ok: true, criteriaLocked: used }
  },
)

// ───────── CO-02 : dépôt d'une soumission ─────────

const authorSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  email: z.string().trim().toLowerCase().email(),
  affiliation: z.string().trim().min(2).max(200),
  institutionId: z.string().optional().nullable(),
})
const submissionBody = z.object({
  themeId: z.string().min(1, 'Choisissez un thème.'),
  title: z.string().trim().min(10, 'Titre de 10 caractères minimum.').max(300),
  abstract: z.string().trim().min(100, 'Résumé de 100 caractères minimum.').max(3000),
  keywords: z.array(z.string().trim().min(2).max(60)).min(3, 'Au moins 3 mots-clés.').max(8),
  authors: z.array(authorSchema).min(1, 'Au moins un auteur.').max(12),
})

function submissionCode(slug: string, start: Date) {
  const head = slug.split('-')[0].replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase() || 'R6'
  return `${head}${/\d{4}$/.test(head) ? '' : start.getUTCFullYear()}`
}

route(
  submissionsRouter,
  {
    method: 'post',
    path: '/events/:id/submissions',
    tag: 'M3 · Soumissions',
    summary: 'Soumettre une communication (PDF) — refusée après la date limite ; numéro et accusé de réception ; affectation automatique des évaluateurs',
    auth: true,
    multipart: true,
    pre: [upload.single('file')],
    body: submissionBody,
    status: 201,
  },
  async ({ user, params, body, req }) => {
    const ev = await prisma.event.findFirst({ where: { OR: [{ id: params.id }, { slug: params.id }] }, include: { themes: true } })
    if (!ev || ev.status !== 'APPROVED') throw notFound('Événement introuvable.')
    if (!ev.cfpOpen) throw unprocessable('L’appel à communications n’est pas ouvert.')
    if (!cfpIsOpen(ev)) throw unprocessable('La date limite de soumission est dépassée : les soumissions ne sont plus acceptées.')
    if (!ev.themes.some((t) => t.id === body.themeId)) throw badRequest('Thème inconnu pour cet événement.')
    const file = req.file
    if (!file) throw badRequest('Le manuscrit (PDF) est obligatoire.')
    if (!isPdf(file.buffer)) throw badRequest('Le fichier doit être un PDF.')

    const institutions = await prisma.institution.findMany()
    const anonymous = await anonymizePdf(file.buffer).catch(() => {
      throw badRequest('PDF illisible ou protégé.')
    })
    const [originalKey, anonymousKey] = await Promise.all([saveFile('submissions', file.buffer), saveFile('submissions-anon', anonymous)])

    const created = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ev.id}))`
      const seq = (await tx.submission.count({ where: { eventId: ev.id } })) + 1
      const number = `${submissionCode(ev.slug, ev.startDate)}-${String(seq).padStart(4, '0')}`
      const s = await tx.submission.create({
        data: {
          number,
          eventId: ev.id,
          themeId: body.themeId,
          submitterId: user.id,
          title: body.title,
          abstract: body.abstract,
          keywords: body.keywords,
          authors: {
            create: body.authors.map((a, position) => ({
              position,
              fullName: a.fullName,
              email: a.email,
              affiliation: a.affiliation,
              institutionId: a.institutionId ?? institutions.find((i) => a.affiliation.toLowerCase().includes(i.name.toLowerCase()))?.id ?? null,
            })),
          },
          files: { create: { version: 1, originalKey, originalName: file.originalname.slice(0, 200) || `${number}.pdf`, anonymousKey, size: file.size } },
        },
      })
      await log({ actorId: user.id, action: 'submission.created', entity: 'submission', entityId: s.id, data: { number, event: ev.id } }, tx)
      return s
    })

    await notify({
      userId: user.id,
      email: user.email,
      subject: `Accusé de réception — soumission ${created.number}`,
      body: `Votre communication « ${created.title} » a bien été reçue le ${created.createdAt.toLocaleString('fr-FR', { timeZone: 'Africa/Algiers' })} sous le numéro ${created.number}.\nVous pouvez suivre son évaluation dans votre espace.`,
      link: `/espace/soumissions/${created.id}`,
    })
    const assignment = await autoAssign(ev.id, null, [created.id])
    const s = await loadSubmission(created.id)
    return { ...serializeSubmission(s, 'author', user), acknowledgment: { number: created.number, receivedAt: created.createdAt }, assignmentWarnings: assignment.warnings.length }
  },
)

// ───────── CO-03 : affectation automatique ─────────

export async function autoAssign(eventId: string, actorId: string | null, onlyIds?: string[], db: Db = prisma) {
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, include: { committee: { where: { role: 'EVALUATOR' }, include: { user: { include: { institution: true } } } } } })
  const subs = await db.submission.findMany({
    where: { eventId, status: { in: ['SUBMITTED', 'UNDER_REVIEW'] }, ...(onlyIds ? { id: { in: onlyIds } } : {}) },
    include: { authors: { include: {} }, submitter: { select: { email: true, institutionId: true } }, assignments: true },
  })
  const reviewers: Reviewer[] = ev.committee.map((m) => ({ userId: m.userId, email: m.user.email, institutionId: m.user.institutionId, institutionName: m.user.institution.name }))
  const papers: Paper[] = subs.map((s) => ({
    id: s.id,
    number: s.number,
    authorEmails: [...s.authors.map((a) => a.email), s.submitter.email],
    institutionIds: [...s.authors.map((a) => a.institutionId).filter((x): x is string => !!x), s.submitter.institutionId],
    institutionNames: s.authors.map((a) => a.affiliation),
    assigned: s.assignments.map((a) => a.evaluatorId),
  }))
  const loads = await db.assignment.groupBy({ by: ['evaluatorId'], where: { submission: { eventId } }, _count: { _all: true } })
  const { plan, warnings } = planAssignments(papers, reviewers, ev.reviewersPerSubmission, Object.fromEntries(loads.map((l) => [l.evaluatorId, l._count._all])))
  for (const { paperId, reviewerId } of plan) {
    const existing = await db.assignment.count({ where: { submissionId: paperId } })
    await db.assignment.create({ data: { submissionId: paperId, evaluatorId: reviewerId, label: `Évaluateur ${String.fromCharCode(65 + existing)}`, dueAt: ev.reviewDeadline } })
    await db.submission.update({ where: { id: paperId }, data: { status: 'UNDER_REVIEW' } })
    const r = reviewers.find((x) => x.userId === reviewerId)!
    const p = papers.find((x) => x.id === paperId)!
    await notify({ userId: reviewerId, email: r.email, subject: `Nouvelle évaluation — ${p.number}`, body: `La soumission anonymisée ${p.number} (« ${ev.title} ») vous est assignée.${ev.reviewDeadline ? ` Évaluation attendue avant le ${ev.reviewDeadline.toLocaleDateString('fr-FR')}.` : ''}`, link: '/espace/evaluations' }, db)
  }
  if (plan.length) await log({ actorId, action: 'assignment.auto', entity: 'event', entityId: eventId, data: { assigned: plan.length, warnings: warnings.map((w) => w.number) } }, db)
  return { assigned: plan.length, warnings }
}

route(
  submissionsRouter,
  { method: 'post', path: '/events/:id/assign', tag: 'M3 · Évaluation', summary: 'Relancer l’affectation automatique (soumissions sans assez d’évaluateurs)', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id }, include: { committee: true } })
    if (!ev) throw notFound()
    if (!isCommittee(user, ev)) throw forbidden('Réservé au président du comité et à l’organisateur.')
    return autoAssign(ev.id, user.id)
  },
)

// ───────── Lecture (CO-04) ─────────

route(submissionsRouter, { method: 'get', path: '/submissions/mine', tag: 'M3 · Soumissions', summary: 'Mes soumissions (auteur) et leur statut', auth: true }, async ({ user }) => {
  const rows = await prisma.submission.findMany({ where: { submitterId: user.id }, include: submissionInclude, orderBy: { createdAt: 'desc' } })
  return rows.map((s) => serializeSubmission(s, 'author', user))
})

route(submissionsRouter, { method: 'get', path: '/submissions/:id', tag: 'M3 · Soumissions', summary: 'Détail : vue auteur, vue évaluateur anonymisée ou vue comité, selon la relation (contrôlé côté serveur)', auth: true }, async ({ user, params }) => {
  const s = await loadSubmission(params.id)
  const rel = relationTo(user, s)
  if (!rel) throw forbidden()
  return serializeSubmission(s, rel, user)
})

route(
  submissionsRouter,
  { method: 'get', path: '/submissions/:id/file-url', tag: 'M3 · Soumissions', summary: 'URL signée et temporaire du manuscrit — l’évaluateur reçoit uniquement la copie anonymisée (métadonnées supprimées)', auth: true },
  async ({ user, params }) => {
    const s = await loadSubmission(params.id)
    const rel = relationTo(user, s)
    if (!rel) throw forbidden()
    const f = s.files[0]
    if (!f) throw notFound('Aucun fichier.')
    await log({ actorId: user.id, action: `submission.file.${rel}`, entity: 'submission', entityId: s.id })
    return rel === 'evaluator' ? signFile(f.anonymousKey, `${s.number}-anonyme.pdf`) : signFile(f.originalKey, f.originalName)
  },
)
