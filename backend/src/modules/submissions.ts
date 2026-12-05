import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { fullName, hasRole, type AuthContext } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { verificationCode } from '../common/codes.js'
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../common/errors.js'
import { route } from '../common/http.js'
import { notify } from '../common/notify.js'
import { anonymizePdf, evaluationReportPdf } from '../common/pdf.js'
import { canManageEvent, loadEventOr404 } from '../common/permissions.js'
import { prisma } from '../common/prisma.js'
import {
  endOfDay,
  recommendationFromUi,
  recommendationUi,
  serializeForAuthor,
  serializeForCommittee,
  serializeForEvaluator,
  submissionInclude,
  type SubmissionWithAll,
} from '../common/serializers.js'
import { contentDisposition, isPdf, readFile, saveFile, signedFileUrl } from '../common/storage.js'
import { config } from '../config.js'
import type { Prisma } from '../generated/prisma/client.js'
import { autoAssign, eligibilityFor, nextLabel, normalise } from './assignment.js'

export const submissionsRouter = Router()

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 } })

const recommendationLabel: Record<string, string> = {
  ACCEPT: 'Acceptée',
  MINOR_REVISION: 'Révisions mineures demandées',
  REJECT: 'Refusée',
}

// ─────────── Relation de l'utilisateur à une soumission ───────────

type Relation = 'evaluator' | 'author' | 'committee'

async function relationTo(auth: AuthContext, s: SubmissionWithAll): Promise<Relation | null> {
  // Priorité au rôle d'évaluateur : un évaluateur assigné reçoit TOUJOURS la vue anonymisée.
  if (s.assignments.some((a) => a.evaluatorId === auth.user.id && a.status !== 'DECLINED')) return 'evaluator'
  if (s.submitterId === auth.user.id || s.authors.some((a) => !!auth.user.email && a.email.toLowerCase() === auth.user.email.toLowerCase())) return 'author'
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: s.eventId } })
  if (canManageEvent(auth, ev)) return 'committee'
  const m = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: s.eventId, userId: auth.user.id } } })
  if (m?.role === 'PRESIDENT') return 'committee'
  return null
}

function serializeFor(rel: Relation, s: SubmissionWithAll, auth: AuthContext) {
  if (rel === 'evaluator') return { ...serializeForEvaluator(s, auth.user.id), viewerRelation: rel }
  if (rel === 'author') return { ...serializeForAuthor(s), viewerRelation: rel }
  return { ...serializeForCommittee(s), viewerRelation: rel }
}

async function loadSubmission(id: string) {
  const s = await prisma.submission.findFirst({ where: { OR: [{ id }, { number: id }] }, include: submissionInclude })
  if (!s) throw notFound('Soumission introuvable.')
  return s
}

async function respond(auth: AuthContext, id: string) {
  const s = await loadSubmission(id)
  const rel = await relationTo(auth, s)
  if (!rel) throw forbidden()
  return serializeFor(rel, s, auth)
}

async function nextNumber(eventId: string, slug: string) {
  const prefix = slug.split('-').slice(0, 2).join('').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  const count = await prisma.submission.count({ where: { eventId } })
  return { prefix, start: count + 1 }
}

async function resolveInstitution(affiliation: string) {
  const n = normalise(affiliation)
  const all = await prisma.institution.findMany({ select: { id: true, name: true, acronym: true } })
  const hit = all.find((i) => {
    const name = normalise(i.name)
    const acr = i.acronym ? normalise(i.acronym) : ''
    return (name.length > 3 && n.includes(name)) || (acr.length >= 3 && ` ${n} `.includes(` ${acr} `))
  })
  return hit?.id ?? null
}

// ─────────── Dépôt ───────────

const authorSchema = z.object({
  name: z.string().trim().min(3).max(150),
  email: z.string().trim().toLowerCase().email(),
  affiliation: z.string().trim().min(2).max(250),
  isCorresponding: z.boolean().optional(),
})

const submissionFields = z.object({
  title: z.string().trim().min(10, 'Titre : 10 caractères minimum.').max(300),
  abstract: z.string().trim().min(100, 'Résumé : 100 caractères minimum.').max(5000),
  keywords: z.union([z.array(z.string().trim().min(2).max(60)), z.string()]).transform((k) =>
    (Array.isArray(k) ? k : k.split(/[;,]/)).map((s) => s.trim()).filter(Boolean),
  ),
  authors: z.array(authorSchema).min(1).max(15),
  themeId: z.string().optional(),
  track: z.string().optional(),
  anonymityConfirmed: z.union([z.boolean(), z.enum(['true', 'false'])]).transform((v) => v === true || v === 'true'),
})

route(
  submissionsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/submissions',
    tags: ['M3 · Soumissions'],
    summary: 'Déposer une communication (PDF anonymisé) — refusé automatiquement après la date limite',
    auth: true,
    multipart: true,
    pre: [upload.single('file')],
    body: submissionFields,
    status: 201,
  },
  async ({ auth, params, body, req }) => {
    const ev = await loadEventOr404(params.id)
    if (ev.status !== 'APPROVED' || !ev.cfpPublished) throw unprocessable('Aucun appel à communications n’est ouvert pour cette manifestation.')
    if (!ev.submissionDeadline || new Date() > endOfDay(ev.submissionDeadline)) {
      throw unprocessable('La date limite de soumission est dépassée : les nouvelles soumissions ne sont plus acceptées.')
    }
    if (ev.submissionOpenAt && new Date() < ev.submissionOpenAt) throw unprocessable('L’appel à communications n’est pas encore ouvert.')
    if (body.keywords.length < 3 || body.keywords.length > 8) throw badRequest('Indiquez entre 3 et 8 mots-clés.')
    if (!body.anonymityConfirmed) throw badRequest('Confirmez que le manuscrit ne contient aucune information permettant d’identifier les auteurs.')
    const file = req.file
    if (!file) throw badRequest('Le manuscrit (PDF) est obligatoire.')
    if (!ev.acceptedFormats.includes('application/pdf') || !isPdf(file.buffer)) throw badRequest('Format refusé : seul un fichier PDF valide est accepté.')
    const maxMb = Math.min(ev.maxFileSizeMb, config.maxUploadMb)
    if (file.size > maxMb * 1024 * 1024) throw badRequest(`Fichier trop volumineux (maximum ${maxMb} Mo).`)
    const theme = body.themeId
      ? await prisma.eventTheme.findFirst({ where: { id: body.themeId, eventId: ev.id } })
      : await prisma.eventTheme.findFirst({ where: { eventId: ev.id, name: body.track ?? '' } })
    if (!theme) throw badRequest('Thématique inconnue pour cette manifestation.')
    const dup = await prisma.submission.findFirst({ where: { eventId: ev.id, submitterId: auth.user.id, title: { equals: body.title, mode: 'insensitive' }, status: { not: 'WITHDRAWN' } } })
    if (dup) throw conflict(`Vous avez déjà déposé cette communication (${dup.number}).`)

    let anonymized: Buffer
    try {
      anonymized = await anonymizePdf(file.buffer, 'Manuscrit')
    } catch {
      throw badRequest('Le PDF est illisible ou protégé par mot de passe.')
    }
    const authorsWithInst = await Promise.all(body.authors.map(async (a) => ({ ...a, institutionId: await resolveInstitution(a.affiliation) })))
    const { prefix, start } = await nextNumber(ev.id, ev.slug)

    let created: { id: string; number: string } | null = null
    for (let n = start; !created && n < start + 50; n++) {
      const number = `${prefix}-${String(n).padStart(4, '0')}`
      try {
        created = await prisma.$transaction(async (tx) => {
          const original = await saveFile({ buffer: file.buffer, originalName: file.originalname, mimeType: 'application/pdf', ownerId: auth.user.id, folder: 'submissions/original' }, tx)
          const anon = await saveFile({ buffer: anonymized, originalName: `${number}-anonyme-v1.pdf`, mimeType: 'application/pdf', ownerId: null, folder: 'submissions/anonymized' }, tx)
          const s = await tx.submission.create({
            data: {
              number,
              eventId: ev.id,
              submitterId: auth.user.id,
              themeId: theme.id,
              title: body.title,
              abstract: body.abstract,
              keywords: body.keywords,
              authors: {
                create: authorsWithInst.map((a, i) => ({
                  position: i + 1,
                  fullName: a.name,
                  email: a.email,
                  affiliation: a.affiliation,
                  institutionId: a.institutionId,
                  isCorresponding: a.isCorresponding ?? i === 0,
                })),
              },
              files: { create: { version: 1, originalFileId: original.id, anonymizedFileId: anon.id } },
            },
          })
          await audit({ actorId: auth.user.id, action: 'submission.create', entity: 'submission', entityId: s.id, metadata: { number }, ip: req.ip }, tx)
          return s
        })
      } catch (err) {
        if ((err as { code?: string }).code === 'P2002') continue // numéro déjà pris (dépôt concurrent) : on réessaie
        throw err
      }
    }
    if (!created) throw conflict('Impossible d’attribuer un numéro de soumission, réessayez.')

    await notify({
      userId: auth.user.id,
      type: 'submission.created',
      title: `Accusé de réception — soumission ${created.number}`,
      body: `Votre communication « ${body.title} » a bien été reçue pour « ${ev.title} » sous le numéro ${created.number}. Vous pouvez suivre son évaluation depuis votre espace.`,
      href: `/espace/soumissions/${created.id}`,
    })
    const president = await prisma.committeeMember.findFirst({ where: { eventId: ev.id, role: 'PRESIDENT' } })
    for (const uid of new Set([president?.userId, ev.organizerId].filter((x): x is string => !!x))) {
      await notify({ userId: uid, type: 'submission.new', title: `Nouvelle soumission ${created.number}`, body: `« ${body.title} » (${theme.name}).`, href: `/espace/comite`, sendEmail: false })
    }
    // Affectation automatique immédiate (2 évaluateurs par défaut, règles de conflit d'intérêts)
    const assignment = await autoAssign(ev.id, null, [created.id])
    const result = await respond(auth, created.id)
    return { ...result, assignmentWarnings: assignment.warnings.map((w) => w.message) }
  },
)

// ─────────── Consultation ───────────

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'get',
    path: '/',
    tags: ['M3 · Soumissions'],
    summary: 'Soumissions : « mine » (auteur), « review » (évaluateur, anonymisées), « committee » (président / organisateur)',
    auth: true,
    query: z.object({ scope: z.enum(['mine', 'review', 'committee']).default('mine'), eventId: z.string().optional(), status: z.string().optional() }),
  },
  async ({ auth, query }) => {
    if (query.scope === 'review') {
      const rows = await prisma.submission.findMany({
        where: { assignments: { some: { evaluatorId: auth.user.id, status: { not: 'DECLINED' } } }, ...(query.eventId ? { eventId: query.eventId } : {}) },
        include: submissionInclude,
        orderBy: { createdAt: 'desc' },
      })
      return rows.map((s) => ({ ...serializeForEvaluator(s, auth.user.id), viewerRelation: 'evaluator' }))
    }
    if (query.scope === 'committee') {
      const presided = await prisma.committeeMember.findMany({ where: { userId: auth.user.id, role: 'PRESIDENT' }, select: { eventId: true } })
      const managed = await prisma.event.findMany({
        where: hasRole(auth, 'ADMIN') ? {} : { OR: [{ organizerId: auth.user.id }, ...auth.scopes.filter((s) => s.role === 'LAB_DIRECTOR' && s.laboratoryId).map((s) => ({ laboratoryId: s.laboratoryId! }))] },
        select: { id: true },
      })
      const eventIds = [...new Set([...presided.map((p) => p.eventId), ...managed.map((m) => m.id)])].filter((id) => !query.eventId || id === query.eventId)
      const rows = await prisma.submission.findMany({ where: { eventId: { in: eventIds } }, include: submissionInclude, orderBy: { createdAt: 'desc' } })
      // Si l'utilisateur est aussi évaluateur d'une soumission, il reçoit la vue anonymisée pour celle-ci.
      return rows.map((s) =>
        s.assignments.some((a) => a.evaluatorId === auth.user.id)
          ? { ...serializeForEvaluator(s, auth.user.id), viewerRelation: 'evaluator' }
          : { ...serializeForCommittee(s), viewerRelation: 'committee' },
      )
    }
    const rows = await prisma.submission.findMany({
      where: { OR: [{ submitterId: auth.user.id }, ...(auth.user.email ? [{ authors: { some: { email: { equals: auth.user.email, mode: 'insensitive' as const } } } }] : [])], ...(query.eventId ? { eventId: query.eventId } : {}) },
      include: submissionInclude,
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((s) => ({ ...serializeForAuthor(s), viewerRelation: 'author' }))
  },
)

route(
  submissionsRouter,
  '/submissions',
  { method: 'get', path: '/:id', tags: ['M3 · Soumissions'], summary: 'Détail d’une soumission (vue filtrée selon la relation : auteur / évaluateur anonymisé / comité)', auth: true },
  async ({ auth, params }) => respond(auth, params.id),
)

/** Choisit le fichier selon la relation : les évaluateurs reçoivent UNIQUEMENT la copie anonymisée. */
async function manuscriptFor(auth: AuthContext, id: string, version?: number) {
  const s = await loadSubmission(id)
  const rel = await relationTo(auth, s)
  if (!rel) throw forbidden()
  const file = await prisma.submissionFile.findFirst({
    where: { submissionId: s.id, ...(version ? { version } : {}) },
    orderBy: { version: 'desc' },
    include: { originalFile: true, anonymizedFile: true },
  })
  if (!file) throw notFound('Aucun fichier.')
  const stored = rel === 'evaluator' ? file.anonymizedFile : file.originalFile
  const name = rel === 'evaluator' ? `${s.number}-anonyme-v${file.version}.pdf` : stored.originalName
  return { s, rel, stored, name }
}

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'get',
    path: '/:id/file',
    tags: ['M3 · Soumissions'],
    summary: 'Télécharger le manuscrit — les évaluateurs reçoivent UNIQUEMENT la copie anonymisée',
    auth: true,
    produces: 'pdf',
    query: z.object({ version: z.coerce.number().int().min(1).optional() }),
  },
  async ({ auth, params, query, res }) => {
    const { s, rel, stored, name } = await manuscriptFor(auth, params.id, query.version)
    await audit({ actorId: auth.user.id, action: `submission.download.${rel}`, entity: 'submission', entityId: s.id })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(name))
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(await readFile(stored.storageKey))
  },
)

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'get',
    path: '/:id/file-url',
    tags: ['M3 · Soumissions'],
    summary: 'URL signée et temporaire (5 min) du manuscrit — copie anonymisée pour les évaluateurs',
    description: 'Les droits sont vérifiés à l’émission. L’URL renvoyée (`/api/files/{token}`) ne contient ni chemin de stockage ni identité, et expire.',
    auth: true,
    query: z.object({ version: z.coerce.number().int().min(1).optional() }),
  },
  async ({ auth, params, query }) => {
    const { s, rel, stored, name } = await manuscriptFor(auth, params.id, query.version)
    await audit({ actorId: auth.user.id, action: `submission.signed_url.${rel}`, entity: 'submission', entityId: s.id })
    return signedFileUrl(stored.id, name)
  },
)

// ─────────── Affectation des évaluateurs ───────────

async function assertChair(auth: AuthContext, eventId: string) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } })
  const m = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId, userId: auth.user.id } } })
  if (m?.role !== 'PRESIDENT' && !canManageEvent(auth, ev)) throw forbidden('Réservé au président du comité scientifique.')
  return ev
}

route(
  submissionsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/assignments/auto',
    tags: ['M3 · Évaluation'],
    summary: 'Affectation automatique (N évaluateurs/soumission, exclusion des conflits, équilibrage de charge)',
    auth: true,
  },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    await assertChair(auth, ev.id)
    return autoAssign(ev.id, auth.user.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  { method: 'get', path: '/:id/eligible-evaluators', tags: ['M3 · Évaluation'], summary: 'Éligibilité des évaluateurs (avec motif d’exclusion)', auth: true },
  async ({ auth, params }) => {
    const s = await loadSubmission(params.id)
    await assertChair(auth, s.eventId)
    return eligibilityFor(s.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'post',
    path: '/:id/assignments',
    tags: ['M3 · Évaluation'],
    summary: 'Affectation manuelle d’un évaluateur (les règles de conflit d’intérêts restent appliquées)',
    auth: true,
    body: z.object({ evaluatorId: z.string() }),
    status: 201,
  },
  async ({ auth, params, body }) => {
    const s = await loadSubmission(params.id)
    const ev = await assertChair(auth, s.eventId)
    if (!['SUBMITTED', 'UNDER_REVIEW', 'REVISED'].includes(s.status)) throw conflict('Cette soumission n’est plus en évaluation.')
    const elig = (await eligibilityFor(s.id)).find((e) => e.userId === body.evaluatorId)
    if (!elig) throw badRequest('Cet utilisateur n’est pas évaluateur dans le comité de la manifestation.')
    if (!elig.eligible) throw conflict(`Affectation impossible : ${elig.reason}.`)
    const label = nextLabel(s.assignments.map((a) => a.anonLabel))
    await prisma.$transaction(async (tx) => {
      await tx.evaluatorAssignment.create({ data: { submissionId: s.id, evaluatorId: body.evaluatorId, anonLabel: label, method: 'MANUAL', dueAt: ev.reviewDeadline } })
      if (s.status === 'SUBMITTED') await tx.submission.update({ where: { id: s.id }, data: { status: 'UNDER_REVIEW' } })
      await audit({ actorId: auth.user.id, action: 'assignment.manual', entity: 'submission', entityId: s.id, metadata: { evaluatorId: body.evaluatorId, label } }, tx)
    })
    await notify({ userId: body.evaluatorId, type: 'assignment.created', title: `Nouvelle communication à évaluer — ${ev.title}`, body: `La soumission anonymisée ${s.number} vous a été assignée.`, href: '/espace/evaluations' })
    return respond(auth, s.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  { method: 'delete', path: '/:id/assignments/:assignmentId', tags: ['M3 · Évaluation'], summary: 'Retirer une affectation (sans évaluation rendue)', auth: true },
  async ({ auth, params }) => {
    const s = await loadSubmission(params.id)
    await assertChair(auth, s.eventId)
    const a = s.assignments.find((x) => x.id === params.assignmentId)
    if (!a) throw notFound()
    if (a.evaluation) throw conflict('Cette évaluation a déjà été rendue.')
    await prisma.evaluatorAssignment.delete({ where: { id: a.id } })
    await audit({ actorId: auth.user.id, action: 'assignment.remove', entity: 'submission', entityId: s.id, metadata: { evaluatorId: a.evaluatorId } })
    return respond(auth, s.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'post',
    path: '/:id/conflict',
    tags: ['M3 · Évaluation'],
    summary: 'L’évaluateur déclare un conflit d’intérêts : l’affectation est déclinée et un remplaçant est recherché',
    auth: true,
    body: z.object({ reason: z.string().trim().min(5).max(500) }),
  },
  async ({ auth, params, body }) => {
    const s = await loadSubmission(params.id)
    const a = s.assignments.find((x) => x.evaluatorId === auth.user.id && x.status === 'ASSIGNED')
    if (!a) throw forbidden()
    await prisma.$transaction([
      prisma.conflictOfInterest.upsert({
        where: { submissionId_userId: { submissionId: s.id, userId: auth.user.id } },
        update: { reason: body.reason },
        create: { submissionId: s.id, userId: auth.user.id, reason: body.reason },
      }),
      prisma.evaluatorAssignment.update({ where: { id: a.id }, data: { status: 'DECLINED' } }),
    ])
    await audit({ actorId: auth.user.id, action: 'assignment.conflict_declared', entity: 'submission', entityId: s.id })
    const replacement = await autoAssign(s.eventId, null, [s.id])
    return { ok: true, replacement: replacement.created, warnings: replacement.warnings.map((w) => w.message) }
  },
)

// ─────────── Évaluation ───────────

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'put',
    path: '/:id/evaluation',
    tags: ['M3 · Évaluation'],
    summary: 'Rendre (ou modifier avant décision) son évaluation : notes par critère, note pondérée calculée',
    auth: true,
    body: z.object({
      scores: z.record(z.string(), z.coerce.number().int().min(0).max(20)),
      recommendation: z.enum(['accepte', 'accepte_reserve', 'refuse']),
      generalAssessment: z.string().trim().min(20, 'Appréciation générale : 20 caractères minimum.').max(5000),
      commentsAuthors: z.string().trim().min(20, 'Commentaires aux auteurs : 20 caractères minimum.').max(10000),
      commentsCommittee: z.string().trim().max(5000).default(''),
    }),
  },
  async ({ auth, params, body, req }) => {
    const s = await loadSubmission(params.id)
    const a = s.assignments.find((x) => x.evaluatorId === auth.user.id && x.status !== 'DECLINED')
    if (!a) throw forbidden('Cette soumission ne vous est pas assignée.')
    if (s.decisions.length && s.decisions[0].version === s.version) throw conflict('La décision finale a été rendue : l’évaluation est close.')
    const criteria = await prisma.evaluationCriterion.findMany({ where: { eventId: s.eventId }, orderBy: { position: 'asc' } })
    for (const c of criteria) {
      const v = body.scores[c.key]
      if (v == null) throw badRequest(`Note manquante : ${c.label}.`)
      if (v < 0 || v > c.maxScore) throw badRequest(`${c.label} : note entre 0 et ${c.maxScore}.`)
    }
    const overall = weightedScore(criteria.map((c) => ({ weight: Number(c.weight), maxScore: c.maxScore, score: body.scores[c.key] })))
    await prisma.$transaction(async (tx) => {
      const evaluation = await tx.evaluation.upsert({
        where: { assignmentId: a.id },
        update: {
          overallScore: overall,
          recommendation: recommendationFromUi[body.recommendation],
          generalAssessment: body.generalAssessment,
          commentsToAuthors: body.commentsAuthors,
          confidentialComments: body.commentsCommittee,
          submittedAt: new Date(),
        },
        create: {
          assignmentId: a.id,
          overallScore: overall,
          recommendation: recommendationFromUi[body.recommendation],
          generalAssessment: body.generalAssessment,
          commentsToAuthors: body.commentsAuthors,
          confidentialComments: body.commentsCommittee,
        },
      })
      await tx.evaluationScore.deleteMany({ where: { evaluationId: evaluation.id } })
      await tx.evaluationScore.createMany({ data: criteria.map((c) => ({ evaluationId: evaluation.id, criterionId: c.id, score: body.scores[c.key] })) })
      await tx.evaluatorAssignment.update({ where: { id: a.id }, data: { status: 'SUBMITTED' } })
      await audit({ actorId: auth.user.id, action: 'evaluation.submit', entity: 'submission', entityId: s.id, metadata: { label: a.anonLabel, overall }, ip: req.ip }, tx)
    })
    const president = await prisma.committeeMember.findFirst({ where: { eventId: s.eventId, role: 'PRESIDENT' } })
    if (president) {
      const remaining = s.assignments.filter((x) => x.status === 'ASSIGNED' && x.id !== a.id).length
      await notify({
        userId: president.userId,
        type: 'evaluation.submitted',
        title: `Évaluation reçue — ${s.number}`,
        body: `${a.anonLabel} a rendu son évaluation (${overall.toFixed(2)}/20).${remaining ? ` ${remaining} évaluation(s) en attente.` : ' Toutes les évaluations sont rendues : la décision peut être prise.'}`,
        href: '/espace/comite',
        sendEmail: remaining === 0,
      })
    }
    return respond(auth, s.id)
  },
)

/** Note globale sur 20 : Σ (note/max × poids) / Σ poids × 20. */
export function weightedScore(items: Array<{ weight: number; maxScore: number; score: number }>) {
  const totalWeight = items.reduce((s, i) => s + i.weight, 0)
  if (!totalWeight) return 0
  const v = items.reduce((s, i) => s + (i.score / i.maxScore) * i.weight, 0) / totalWeight
  return Math.round(v * 20 * 100) / 100
}

// ─────────── Décision du président ───────────

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'post',
    path: '/:id/decision',
    tags: ['M3 · Décisions'],
    summary: 'Décision du président : accepter, refuser ou demander des révisions mineures (génère le rapport anonymisé)',
    auth: true,
    body: z.object({ decision: z.enum(['accepte', 'accepte_reserve', 'refuse']), comment: z.string().trim().max(5000).optional() }),
  },
  async ({ auth, params, body, req }) => {
    const s = await loadSubmission(params.id)
    const ev = await assertChair(auth, s.eventId)
    if (s.assignments.some((a) => a.evaluatorId === auth.user.id)) throw forbidden('Vous êtes évaluateur de cette soumission : la décision revient à un autre membre habilité.')
    if (!['UNDER_REVIEW', 'REVISED'].includes(s.status)) throw conflict('Aucune décision attendue pour cette soumission.')
    const active = s.assignments.filter((a) => a.status !== 'DECLINED')
    const done = active.filter((a) => a.evaluation)
    if (done.length === 0) throw conflict('Aucune évaluation rendue : décision impossible.')
    if (s.status === 'UNDER_REVIEW' && done.length < active.length) throw conflict(`Évaluations incomplètes (${done.length}/${active.length}).`)
    const decision = recommendationFromUi[body.decision]
    const status = decision === 'ACCEPT' ? 'ACCEPTED' : decision === 'REJECT' ? 'REJECTED' : 'MINOR_REVISION'
    const code = verificationCode('RAP')
    await prisma.$transaction(async (tx) => {
      const upd = await tx.submission.updateMany({ where: { id: s.id, status: s.status }, data: { status } })
      if (upd.count !== 1) throw conflict('La soumission vient d’être modifiée, rechargez la page.')
      await tx.submissionDecision.create({ data: { submissionId: s.id, decision, comment: body.comment || null, version: s.version, decidedById: auth.user.id } })
      await tx.generatedDocument.create({ data: { kind: 'EVALUATION_REPORT', verificationCode: code, eventId: s.eventId, submissionId: s.id } })
      await audit({ actorId: auth.user.id, action: `decision.${decision.toLowerCase()}`, entity: 'submission', entityId: s.id, ip: req.ip }, tx)
    })
    const label = recommendationLabel[decision]
    await notify({
      userId: s.submitterId,
      type: 'submission.decision',
      title: `Décision du comité scientifique — ${s.number}`,
      body:
        `Votre communication « ${s.title} » (${ev.title}) : ${label}.` +
        (body.comment ? `\nMessage du comité : ${body.comment}` : '') +
        `\nLe rapport d’évaluation anonymisé est disponible dans votre espace.` +
        (decision === 'MINOR_REVISION' ? '\nVous pouvez déposer une version révisée depuis votre espace.' : ''),
      href: `/espace/soumissions/${s.id}`,
    })
    return respond(auth, s.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  { method: 'get', path: '/:id/report', tags: ['M3 · Décisions'], summary: 'Rapport d’évaluation anonymisé (PDF) — auteur ou comité, après décision', auth: true, produces: 'pdf' },
  async ({ auth, params, res }) => {
    const s = await loadSubmission(params.id)
    const rel = await relationTo(auth, s)
    if (rel !== 'author' && rel !== 'committee') throw forbidden()
    const latest = s.decisions[0]
    if (!latest) throw conflict('Le rapport sera disponible après la décision du comité.')
    const doc = await prisma.generatedDocument.findFirst({ where: { submissionId: s.id, kind: 'EVALUATION_REPORT', revokedAt: null }, orderBy: { issuedAt: 'desc' } })
    const criteria = await prisma.evaluationCriterion.findMany({ where: { eventId: s.eventId }, orderBy: { position: 'asc' } })
    const pdf = await evaluationReportPdf({
      number: s.number,
      title: s.title,
      event: s.event.title,
      decision: recommendationLabel[latest.decision],
      decisionComment: latest.comment,
      decidedAt: latest.createdAt,
      criteria: criteria.map((c) => ({ key: c.key, label: c.label, weight: Number(c.weight), maxScore: c.maxScore })),
      // Uniquement les étiquettes anonymes et les commentaires destinés aux auteurs.
      reviews: s.assignments
        .filter((a) => a.evaluation)
        .map((a) => ({
          label: a.anonLabel,
          scores: Object.fromEntries(a.evaluation!.scores.map((sc) => [sc.criterion.key, sc.score])),
          overall: Number(a.evaluation!.overallScore),
          recommendation: recommendationLabel[a.evaluation!.recommendation],
          general: a.evaluation!.generalAssessment,
          comments: a.evaluation!.commentsToAuthors,
        })),
      code: doc?.verificationCode ?? 'N/A',
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`rapport-evaluation-${s.number}.pdf`))
    res.send(pdf)
  },
)

// ─────────── Révision, retrait, version définitive ───────────

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'post',
    path: '/:id/revision',
    tags: ['M3 · Soumissions'],
    summary: 'Déposer une version révisée (après demande de révisions mineures)',
    auth: true,
    multipart: true,
    pre: [upload.single('file')],
    body: z.object({ responseLetter: z.string().trim().min(20).max(10000) }),
  },
  async ({ auth, params, body, req }) => {
    const s = await loadSubmission(params.id)
    if (s.submitterId !== auth.user.id) throw forbidden()
    if (s.status !== 'MINOR_REVISION') throw conflict('Aucune révision n’est attendue pour cette soumission.')
    const file = req.file
    if (!file || !isPdf(file.buffer)) throw badRequest('Version révisée : fichier PDF requis.')
    const version = s.version + 1
    const anonymized = await anonymizePdf(file.buffer, 'Manuscrit')
    await prisma.$transaction(async (tx) => {
      const original = await saveFile({ buffer: file.buffer, originalName: file.originalname, mimeType: 'application/pdf', ownerId: auth.user.id, folder: 'submissions/original' }, tx)
      const anon = await saveFile({ buffer: anonymized, originalName: `${s.number}-anonyme-v${version}.pdf`, mimeType: 'application/pdf', folder: 'submissions/anonymized' }, tx)
      await tx.submissionFile.create({ data: { submissionId: s.id, version, originalFileId: original.id, anonymizedFileId: anon.id, responseLetter: body.responseLetter } })
      await tx.submission.update({ where: { id: s.id }, data: { version, status: 'REVISED' } })
      await audit({ actorId: auth.user.id, action: 'submission.revision', entity: 'submission', entityId: s.id, metadata: { version } }, tx)
    })
    const president = await prisma.committeeMember.findFirst({ where: { eventId: s.eventId, role: 'PRESIDENT' } })
    if (president) await notify({ userId: president.userId, type: 'submission.revised', title: `Version révisée déposée — ${s.number}`, body: `La version ${version} de « ${s.title} » attend votre décision.`, href: '/espace/comite' })
    return respond(auth, s.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  { method: 'post', path: '/:id/withdraw', tags: ['M3 · Soumissions'], summary: 'Retirer sa soumission (avant décision)', auth: true },
  async ({ auth, params }) => {
    const s = await loadSubmission(params.id)
    if (s.submitterId !== auth.user.id) throw forbidden()
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(s.status)) throw conflict('Retrait impossible à ce stade.')
    await prisma.submission.update({ where: { id: s.id }, data: { status: 'WITHDRAWN' } })
    await audit({ actorId: auth.user.id, action: 'submission.withdraw', entity: 'submission', entityId: s.id })
    return respond(auth, s.id)
  },
)

route(
  submissionsRouter,
  '/submissions',
  {
    method: 'post',
    path: '/:id/final-version',
    tags: ['M7 · Actes'],
    summary: 'Déposer la version définitive (camera-ready) d’une communication acceptée',
    auth: true,
    multipart: true,
    pre: [upload.single('file')],
  },
  async ({ auth, params, req }) => {
    const s = await loadSubmission(params.id)
    if (s.submitterId !== auth.user.id) throw forbidden()
    if (s.status !== 'ACCEPTED') throw conflict('Seules les communications acceptées ont une version définitive.')
    const file = req.file
    if (!file || !isPdf(file.buffer)) throw badRequest('Fichier PDF requis.')
    const version = s.version + 1
    await prisma.$transaction(async (tx) => {
      const original = await saveFile({ buffer: file.buffer, originalName: file.originalname, mimeType: 'application/pdf', ownerId: auth.user.id, folder: 'submissions/final' }, tx)
      const anon = await saveFile({ buffer: await anonymizePdf(file.buffer, 'Version définitive'), originalName: `${s.number}-v${version}.pdf`, mimeType: 'application/pdf', folder: 'submissions/anonymized' }, tx)
      await tx.submissionFile.updateMany({ where: { submissionId: s.id }, data: { isFinal: false } })
      await tx.submissionFile.create({ data: { submissionId: s.id, version, isFinal: true, originalFileId: original.id, anonymizedFileId: anon.id } })
      await tx.submission.update({ where: { id: s.id }, data: { version } })
    })
    return respond(auth, s.id)
  },
)

export type { Prisma }
export { recommendationUi }
export const _internal = { fullName }
