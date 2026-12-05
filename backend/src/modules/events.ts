import { assertFeeBounds } from '../common/pricing.js'
import { Router } from 'express'
import type { Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { fullName, hasRole, requireRole, type AuthContext } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { randomCode, slugify } from '../common/codes.js'
import { badRequest, conflict, forbidden, HttpError, notFound, unprocessable } from '../common/errors.js'
import { canSubmitBefore, latestSubmissionDate, localToday } from '../common/event-time.js'
import { fmtDate, fmtRange, labAvisPdf, proposalPdf } from '../common/pdf.js'
import { paginate, paged, paginationQuery, route } from '../common/http.js'
import { notify, notifyMany } from '../common/notify.js'
import {
  canManageEvent,
  canViewEventFile,
  isDeanOf,
  isEventsOffice,
  isLabDirectorOf,
  isRectorate,
  loadEventOr404,
  visibleEventsWhere,
} from '../common/permissions.js'
import { prisma } from '../common/prisma.js'
import { config } from '../config.js'
import {
  categoryFromUi,
  eventInclude,
  actionUi,
  avisLabel,
  categoryLabel as categoryLabelFr,
  eventStatusLabel,
  eventStatusUi,
  eventTypeFromLabel,
  levelUi,
  serializeEvent,
  type EventWithAll,
} from '../common/serializers.js'
import { contentDisposition, readFile, saveFile } from '../common/storage.js'
import type { EventStatus, EventType, Prisma } from '../generated/prisma/client.js'

export const eventsRouter = Router()

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ')
const optDate = z.union([dateStr, z.literal('')]).optional().transform((v) => (v ? new Date(`${v}T00:00:00Z`) : undefined))

const EVENT_TYPES = Object.keys(eventTypeFromLabel)

/** Postes du budget détaillé de la proposition. */
export const BUDGET_CATEGORIES = [
  'Hébergement',
  'Restauration',
  'Transport',
  'Honoraires et conférenciers',
  'Impression et communication',
  'Logistique et matériel',
  'Autre',
] as const

const budgetLine = z.object({
  category: z.enum(BUDGET_CATEGORIES),
  label: z.string().trim().min(2, 'Libellé du poste : 2 caractères minimum.').max(200),
  amount: z.coerce.number().min(0).max(1e10),
})

/** Budget total : somme du budget détaillé s'il est renseigné, sinon le montant global saisi. */
export function budgetTotal(body: { budget: number; budgetLines?: Array<{ amount: number }> }) {
  return body.budgetLines?.length ? Math.round(body.budgetLines.reduce((s, l) => s + l.amount, 0) * 100) / 100 : body.budget
}

/**
 * Règle de l'établissement : une proposition est soumise AU MOINS un mois avant le début de la manifestation
 * (ex. début le 10 février 2027 → soumission au plus tard le 10 janvier 2027). Vérifié à chaque soumission.
 */
export function assertSubmissionWindow(startDate: string, tz = 'Africa/Algiers', now = new Date()) {
  const today = localToday(tz, now)
  if (canSubmitBefore(startDate, today)) return
  const latest = latestSubmissionDate(startDate)
  throw new HttpError(
    422,
    'SUBMISSION_TOO_LATE',
    `Soumission impossible : une proposition doit être soumise au moins un mois avant le début de la manifestation. ` +
      `Pour un début le ${fmtDate(startDate)}, la date limite de soumission était le ${fmtDate(latest)}. ` +
      `Reportez la date de début ou contactez le service des manifestations.`,
    { field: 'startDate', latestSubmissionDate: latest, today },
  )
}

export const DEFAULT_CRITERIA = [
  { key: 'pertinence', label: 'Pertinence scientifique', weight: 30, maxScore: 5 },
  { key: 'originalite', label: 'Originalité', weight: 25, maxScore: 5 },
  { key: 'methodologie', label: 'Rigueur méthodologique', weight: 30, maxScore: 5 },
  { key: 'presentation', label: 'Qualité de la présentation', weight: 15, maxScore: 5 },
]

const eventBody = z
  .object({
    title: z.string().trim().min(10, 'Le titre doit contenir au moins 10 caractères.').max(250),
    titleEn: z.string().trim().max(250).optional(),
    type: z.string().refine((t) => EVENT_TYPES.includes(t) || Object.values(eventTypeFromLabel).includes(t as EventType), 'Type inconnu'),
    description: z.string().trim().min(40, 'Description : 40 caractères minimum.').max(8000),
    descriptionEn: z.string().trim().max(8000).optional(),
    objectives: z.array(z.string().trim().min(1).max(500)).min(1, 'Au moins un objectif scientifique.').max(20),
    themes: z.array(z.string().trim().min(2).max(150)).min(1, 'Au moins une thématique.').max(20),
    themesEn: z.array(z.string().trim().max(150)).optional(),
    laboratoryId: z.string().optional(),
    laboratory: z.string().optional(),
    /** Option « Autre (écrire) » : structure organisatrice absente de la liste. */
    laboratoryOther: z.string().trim().max(200).optional(),
    departmentId: z.string().optional(),
    facultyId: z.string().optional(),
    responsible: z.string().trim().min(3).max(150),
    startDate: dateStr,
    endDate: dateStr,
    location: z.string().trim().min(3).max(300),
    submissionDeadline: z.union([dateStr, z.literal('')]).optional(),
    notificationDate: z.union([dateStr, z.literal('')]).optional(),
    registrationDeadline: z.union([dateStr, z.literal('')]).optional(),
    budget: z.coerce.number().min(0).max(1e10).default(0),
    budgetLines: z.array(budgetLine).max(50).optional(),
    contactEmail: z.string().trim().email().optional(),
    isInternational: z.boolean().optional(),
    cover: z.string().max(300).optional(),
    organizingCommittee: z.array(z.string().max(200)).max(50).optional(),
    program: z.array(z.object({ day: z.string().max(80), time: z.string().max(20), title: z.string().max(300), speaker: z.string().max(150).optional() })).max(200).optional(),
    speakers: z.array(z.object({ name: z.string().max(150), affiliation: z.string().max(200), topic: z.string().max(300) })).max(50).optional(),
    fees: z.record(z.string(), z.coerce.number().min(0).max(1e7)).optional(),
    /** Bornes du tarif négociable par catégorie (multiples de 10 DA). Absentes : tarif fixe. */
    feeBounds: z
      .record(z.string(), z.object({ min: z.coerce.number().int().min(0).max(1e7).nullable().optional(), max: z.coerce.number().int().min(0).max(1e7).nullable().optional() }))
      .optional(),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure de fin au format HH:MM.').optional(),
    submit: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.laboratoryOther !== undefined && v.laboratoryOther.length < 3)
      ctx.addIssue({ code: 'custom', path: ['laboratoryOther'], message: 'Précisez le laboratoire organisateur (3 caractères minimum).' })
    if (v.endDate < v.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'La date de fin doit suivre la date de début.' })
    if (v.submissionDeadline && v.submissionDeadline >= v.startDate)
      ctx.addIssue({ code: 'custom', path: ['submissionDeadline'], message: 'La date limite doit précéder le début de la manifestation.' })
    if (budgetTotal(v) <= 0)
      ctx.addIssue(
        v.budgetLines?.length
          ? { code: 'custom', path: ['budgetLines'], message: 'Le budget détaillé doit avoir un total positif.' }
          : { code: 'custom', path: ['budget'], message: 'Budget prévisionnel positif requis.' },
      )
  })

type EventBody = z.infer<typeof eventBody>

async function resolveLaboratory(body: Pick<EventBody, 'laboratoryId' | 'laboratory' | 'laboratoryOther'>) {
  if (body.laboratoryOther) return null
  if (body.laboratoryId) return prisma.laboratory.findUnique({ where: { id: body.laboratoryId } })
  if (!body.laboratory) return null
  const m = body.laboratory.match(/\(([^)]+)\)\s*$/)
  return prisma.laboratory.findFirst({
    where: { OR: [{ name: body.laboratory }, { acronym: m?.[1] ?? body.laboratory }, { name: body.laboratory.replace(/\s*\([^)]*\)\s*$/, '') }] },
  })
}

async function loadFull(id: string) {
  const ev = await prisma.event.findUnique({ where: { id }, include: eventInclude })
  if (!ev) throw notFound('Manifestation introuvable.')
  return ev
}

export async function permissionsFor(auth: AuthContext | null, ev: EventWithAll) {
  const manage = canManageEvent(auth, ev)
  const member = auth ? ev.committee.find((m) => m.userId === auth.user.id) : undefined
  return {
    canEdit: manage && ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED'].includes(ev.status),
    canEditBudget: manage && ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(ev.status),
    canSubmit: manage && ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(ev.status),
    canSubmitAvis: ev.status === 'PENDING_LAB_OPINION' && isLabDirectorOf(auth, ev) && auth?.user.id !== ev.organizerId,
    canDecideN2: ev.status === 'PENDING_N2' && isDeanOf(auth, ev),
    canDecideN3: ev.status === 'PENDING_N3' && isRectorate(auth),
    canManageCommittee: manage || member?.role === 'PRESIDENT',
    isPresident: member?.role === 'PRESIDENT',
    isCommitteeMember: !!member,
    canManageAttendance: ev.status === 'APPROVED' && (manage || hasRole(auth, 'ATS_AGENT')),
    canIssueCertificates: ev.status === 'APPROVED' && manage,
    // Avis consultatif du chef de département (le directeur de laboratoire dépose, lui, l'avis officiel en PDF)
    canGiveOpinion: ['PENDING_LAB_OPINION', 'PENDING_N2', 'PENDING_N3'].includes(ev.status) && opinionLevel(auth, ev) !== null,
    canDownloadProposal: canDownloadProposal(auth, ev),
  }
}

export async function respondEvent(auth: AuthContext | null, id: string) {
  const ev = await loadFull(id)
  return serializeEvent(ev, { admin: true, permissions: await permissionsFor(auth, ev) })
}

// ─────────────────────────── M2 — Pages publiques ───────────────────────────

/**
 * CDC § 7 (performance) : la page publique doit tenir un pic d'inscriptions. Les réponses aux
 * visiteurs anonymes sont mises en cache 30 s (navigateur, proxy, CDN) ; jamais celles d'un
 * utilisateur connecté (elles contiennent ses droits), ni les 404.
 */
function publicCache(res: Response, auth: AuthContext | null) {
  res.setHeader('Vary', 'Cookie')
  res.setHeader('Cache-Control', auth ? 'private, no-store' : 'public, max-age=30, stale-while-revalidate=120')
}

route(
  eventsRouter,
  '/public/events',
  {
    method: 'get',
    path: '/',
    tags: ['M2 · Pages publiques'],
    summary: 'Manifestations publiées (validées par le Rectorat) — sans authentification',
    auth: false,
    query: paginationQuery.extend({
      type: z.string().optional(),
      upcoming: z.enum(['true', 'false']).optional(),
      cfpOpen: z.enum(['true', 'false']).optional(),
    }),
  },
  async ({ query, auth, res }) => {
    publicCache(res, auth)
    const where: Prisma.EventWhereInput = { status: 'APPROVED' }
    if (query.q) where.OR = [{ title: { contains: query.q, mode: 'insensitive' } }, { description: { contains: query.q, mode: 'insensitive' } }]
    if (query.type) where.type = (eventTypeFromLabel[query.type] ?? query.type) as EventType
    if (query.upcoming === 'true') where.endDate = { gte: new Date(new Date().toISOString().slice(0, 10)) }
    if (query.cfpOpen === 'true') Object.assign(where, { cfpPublished: true, submissionDeadline: { gte: new Date(new Date().toISOString().slice(0, 10)) } })
    const [rows, total] = await Promise.all([
      prisma.event.findMany({ where, include: eventInclude, orderBy: { startDate: 'asc' }, ...paginate(query.page, query.pageSize) }),
      prisma.event.count({ where }),
    ])
    return paged(rows.map((e) => serializeEvent(e, { admin: false })), total, query.page, query.pageSize)
  },
)

route(
  eventsRouter,
  '/public/events',
  {
    method: 'get',
    path: '/:id',
    tags: ['M2 · Pages publiques'],
    summary: 'Page publique d’une manifestation (identifiant ou slug) — uniquement si validée par le Rectorat',
    auth: false,
  },
  async ({ params, auth, res }) => {
    const ev = await prisma.event.findFirst({ where: { OR: [{ id: params.id }, { slug: params.id }], status: 'APPROVED' }, include: eventInclude })
    if (!ev) throw notFound('Cette manifestation n’existe pas ou n’est pas encore publiée.')
    publicCache(res, auth)
    return serializeEvent(ev, { admin: false, permissions: await permissionsFor(auth, ev) })
  },
)

// ─────────────────────────── M1 — Espace privé ───────────────────────────

route(
  eventsRouter,
  '/events',
  {
    method: 'get',
    path: '/',
    tags: ['M1 · Manifestations'],
    summary: 'Manifestations visibles par l’utilisateur (selon ses rôles et périmètres)',
    auth: true,
    query: paginationQuery.extend({
      status: z.string().optional(),
      scope: z.enum(['all', 'mine', 'to_validate']).default('all'),
    }),
  },
  async ({ auth, query }) => {
    const and: Prisma.EventWhereInput[] = [visibleEventsWhere(auth)]
    if (query.scope === 'mine') and.push({ OR: [{ organizerId: auth.user.id }, ...auth.scopes.filter((s) => s.role === 'LAB_DIRECTOR' && s.laboratoryId).map((s) => ({ laboratoryId: s.laboratoryId! }))] })
    if (query.scope === 'to_validate') {
      const or: Prisma.EventWhereInput[] = []
      for (const s of auth.scopes) if (s.role === 'DEAN' && s.facultyId) or.push({ status: 'PENDING_N2', facultyId: s.facultyId })
      if (auth.roles.has('RECTORATE')) or.push({ status: 'PENDING_N3' })
      and.push(or.length ? { OR: or } : { id: '__none__' })
    }
    if (query.status) {
      const st = (Object.entries(eventStatusUi).find(([, v]) => v === query.status)?.[0] ?? query.status) as EventStatus
      and.push({ status: st })
    }
    if (query.q) and.push({ title: { contains: query.q, mode: 'insensitive' } })
    const where = { AND: and }
    const [rows, total] = await Promise.all([
      prisma.event.findMany({ where, include: eventInclude, orderBy: { updatedAt: 'desc' }, ...paginate(query.page, query.pageSize) }),
      prisma.event.count({ where }),
    ])
    const items = await Promise.all(
      rows.map(async (e) => {
        const admin = await canViewEventFile(auth, e)
        return serializeEvent(e, { admin, permissions: await permissionsFor(auth, e) })
      }),
    )
    return paged(items, total, query.page, query.pageSize)
  },
)

route(
  eventsRouter,
  '/events',
  { method: 'get', path: '/:id', tags: ['M1 · Manifestations'], summary: 'Dossier complet d’une manifestation', auth: true },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    if (!(await canViewEventFile(auth, ev))) {
      if (ev.status === 'APPROVED') {
        const full = await loadFull(ev.id)
        return serializeEvent(full, { admin: false, permissions: await permissionsFor(auth, full) })
      }
      throw forbidden('Vous n’avez pas accès à ce dossier.')
    }
    return respondEvent(auth, ev.id)
  },
)

async function uniqueSlug(title: string, startDate: string) {
  const base = slugify(title.replace(/\(([^)]+)\)/, '$1')).slice(0, 40) || 'manifestation'
  let slug = `${base}-${startDate.slice(0, 4)}`
  while (await prisma.event.findUnique({ where: { slug } })) slug = `${base}-${startDate.slice(0, 4)}-${randomCode(4).toLowerCase()}`
  return slug
}

function feeRows(fees: EventBody['fees'], bounds?: EventBody['feeBounds']) {
  const defaults: Record<string, number> = { communicant: 8000, auditeur: 4000, etudiant: 2000, personnel: 3000 }
  const merged = { ...defaults, ...(fees ?? {}) }
  return Object.entries(merged)
    .filter(([k]) => categoryFromUi[k])
    .map(([k, amount]) => {
      const b = bounds?.[k]
      const min = b?.min ?? null
      const max = b?.max ?? null
      assertFeeBounds(amount, min, max)
      return { category: categoryFromUi[k], amount, minAmount: min, maxAmount: max }
    })
}

route(
  eventsRouter,
  '/events',
  {
    method: 'post',
    path: '/',
    tags: ['M1 · Manifestations'],
    summary: 'Créer une proposition (brouillon, ou soumission directe avec submit=true)',
    auth: true,
    body: eventBody,
    status: 201,
  },
  async ({ auth, body, req }) => {
    requireRole(auth, 'ORGANIZER', 'LAB_DIRECTOR')
    const lab = await resolveLaboratory(body)
    const labScope = auth.scopes.find((s) => s.role === 'LAB_DIRECTOR')
    if (body.laboratoryOther && !auth.roles.has('ORGANIZER') && !auth.roles.has('ADMIN') && labScope?.laboratoryId) {
      throw forbidden('Un directeur de laboratoire propose des manifestations pour son laboratoire.')
    }
    // Un directeur de laboratoire organise pour SON laboratoire.
    if (!auth.roles.has('ORGANIZER') && !auth.roles.has('ADMIN') && labScope?.laboratoryId && lab && lab.id !== labScope.laboratoryId) {
      throw forbidden('Vous ne pouvez proposer des manifestations que pour votre laboratoire.')
    }
    const effectiveLab = body.laboratoryOther ? null : lab ?? (labScope?.laboratoryId ? await prisma.laboratory.findUnique({ where: { id: labScope.laboratoryId } }) : null)
    const facultyId = effectiveLab?.facultyId ?? body.facultyId ?? auth.user.facultyId
    if (!facultyId) throw badRequest('Indiquez le laboratoire ou la faculté de rattachement.')
    const type = (eventTypeFromLabel[body.type] ?? body.type) as EventType
    if (body.submit) assertSubmissionWindow(body.startDate)
    const target = body.submit ? await submissionTarget(effectiveLab?.id ?? null, auth.user.id) : null
    const status: EventStatus = target?.status ?? 'DRAFT'
    // Calculé hors transaction : la requête utilise le client global (sur Vercel, le pool est réduit).
    const slug = await uniqueSlug(body.title, body.startDate)
    const ev = await prisma.$transaction(async (tx) => {
      const created = await tx.event.create({
        data: {
          slug,
          title: body.title,
          titleEn: body.titleEn,
          type,
          description: body.description,
          descriptionEn: body.descriptionEn,
          objectives: body.objectives,
          startDate: new Date(`${body.startDate}T00:00:00Z`),
          endDate: new Date(`${body.endDate}T00:00:00Z`),
          endTime: body.endTime,
          location: body.location,
          contactEmail: body.contactEmail ?? auth.user.email ?? '',
          isInternational: body.isInternational ?? type === 'INTERNATIONAL_CONFERENCE',
          cover: body.cover,
          organizerId: auth.user.id,
          responsibleName: body.responsible,
          facultyId,
          departmentId: body.departmentId ?? effectiveLab?.departmentId ?? auth.user.departmentId,
          laboratoryId: effectiveLab?.id,
          laboratoryOther: body.laboratoryOther || null,
          budgetRequested: budgetTotal(body),
          budgetLines: body.budgetLines ?? [],
          submittedAt: body.submit ? new Date() : null,
          status,
          organizingCommittee: body.organizingCommittee ?? [],
          program: body.program ?? [],
          speakers: body.speakers ?? [],
          submissionDeadline: optDate.parse(body.submissionDeadline),
          notificationDate: optDate.parse(body.notificationDate),
          registrationDeadline: optDate.parse(body.registrationDeadline),
          themes: { create: body.themes.map((name, i) => ({ name, nameEn: body.themesEn?.[i] || null, position: i })) },
          fees: { create: feeRows(body.fees, body.feeBounds) },
          criteria: { create: DEFAULT_CRITERIA.map((c, i) => ({ ...c, position: i })) },
        },
      })
      await tx.eventValidation.create({
        data: { eventId: created.id, level: labScope && !auth.roles.has('ORGANIZER') ? 'N4_LAB' : 'ORGANIZER', action: 'CREATE', toStatus: 'DRAFT', actorId: auth.user.id, comment: 'Création du dossier.' },
      })
      if (target) {
        await tx.eventValidation.create({
          data: { eventId: created.id, level: 'ORGANIZER', action: 'SUBMIT', fromStatus: 'DRAFT', toStatus: target.status, actorId: auth.user.id, comment: target.comment },
        })
      }
      await audit({ actorId: auth.user.id, action: body.submit ? 'event.create_submit' : 'event.create', entity: 'event', entityId: created.id, ip: req.ip }, tx)
      return created
    })
    if (target) await notifyAfterSubmit(ev.id, auth, target)
    return respondEvent(auth, ev.id)
  },
)

route(
  eventsRouter,
  '/events',
  {
    method: 'put',
    path: '/:id',
    tags: ['M1 · Manifestations'],
    summary: 'Modifier une proposition (brouillon / à corriger / refusée) ou les informations publiques d’une manifestation validée',
    auth: true,
    body: eventBody,
  },
  async ({ auth, params, body, req }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageEvent(auth, ev)) throw forbidden()
    if (['PENDING_LAB_OPINION', 'PENDING_N2', 'PENDING_N3'].includes(ev.status)) throw conflict('Le dossier est en cours de validation : modification impossible.')
    const approved = ev.status === 'APPROVED'
    // Soumission demandée avec la modification : la règle du délai est vérifiée AVANT d'enregistrer.
    if (body.submit && !approved) assertSubmissionWindow(body.startDate, ev.timezone)
    if (approved && Number(ev.budgetRequested) !== budgetTotal(body)) {
      throw conflict('Le budget d’une manifestation validée ne peut plus être modifié (budget arrêté par le Rectorat).')
    }
    const lab = await resolveLaboratory(body)
    await prisma.$transaction(async (tx) => {
      await tx.event.update({
        where: { id: ev.id },
        data: {
          title: body.title,
          titleEn: body.titleEn,
          type: (eventTypeFromLabel[body.type] ?? body.type) as EventType,
          description: body.description,
          descriptionEn: body.descriptionEn,
          objectives: body.objectives,
          startDate: new Date(`${body.startDate}T00:00:00Z`),
          endDate: new Date(`${body.endDate}T00:00:00Z`),
          endTime: body.endTime,
          location: body.location,
          contactEmail: body.contactEmail ?? undefined,
          isInternational: body.isInternational,
          cover: body.cover,
          responsibleName: body.responsible,
          laboratoryId: approved ? undefined : body.laboratoryOther ? null : (lab?.id ?? ev.laboratoryId),
          laboratoryOther: approved ? undefined : body.laboratoryOther || (lab ? null : ev.laboratoryOther),
          facultyId: approved ? undefined : (lab?.facultyId ?? ev.facultyId),
          budgetRequested: approved ? undefined : budgetTotal(body),
          budgetLines: approved || !body.budgetLines ? undefined : body.budgetLines,
          organizingCommittee: body.organizingCommittee,
          program: body.program,
          speakers: body.speakers,
          submissionDeadline: optDate.parse(body.submissionDeadline) ?? null,
          notificationDate: optDate.parse(body.notificationDate) ?? null,
          registrationDeadline: optDate.parse(body.registrationDeadline) ?? null,
        },
      })
      // Thématiques : on conserve celles qui portent déjà des soumissions.
      const existing = await tx.eventTheme.findMany({ where: { eventId: ev.id }, include: { _count: { select: { submissions: true } } } })
      for (const t of existing) {
        if (!body.themes.includes(t.name) && t._count.submissions === 0) await tx.eventTheme.delete({ where: { id: t.id } })
      }
      for (const [i, name] of body.themes.entries()) {
        await tx.eventTheme.upsert({
          where: { eventId_name: { eventId: ev.id, name } },
          update: { position: i, nameEn: body.themesEn?.[i] || undefined },
          create: { eventId: ev.id, name, position: i, nameEn: body.themesEn?.[i] || null },
        })
      }
      if (body.fees) {
        for (const f of feeRows(body.fees, body.feeBounds)) {
          await tx.eventFee.upsert({
            where: { eventId_category: { eventId: ev.id, category: f.category } },
            update: { amount: f.amount, minAmount: f.minAmount, maxAmount: f.maxAmount },
            create: { eventId: ev.id, ...f },
          })
        }
      }
      await tx.eventValidation.create({
        data: { eventId: ev.id, level: 'ORGANIZER', action: 'UPDATE', fromStatus: ev.status, toStatus: ev.status, actorId: auth.user.id, comment: approved ? 'Mise à jour des informations publiques.' : 'Modification du dossier.' },
      })
      await audit({ actorId: auth.user.id, action: 'event.update', entity: 'event', entityId: ev.id, ip: req.ip }, tx)
    })
    if (body.submit && !approved) return submitEvent(auth, ev.id, req.ip)
    return respondEvent(auth, ev.id)
  },
)

/**
 * Étape suivant la soumission : avis du directeur du laboratoire porteur, sauf si la manifestation n'a pas de
 * laboratoire de l'université, si le laboratoire n'a pas de directeur, ou si le directeur est lui-même l'auteur
 * de la proposition (il ne peut pas émettre un avis sur son propre dossier) : le dossier va alors directement au doyen.
 */
export async function submissionTarget(laboratoryId: string | null, submitterId: string) {
  const directors = laboratoryId
    ? [...new Set((await prisma.userRole.findMany({ where: { role: 'LAB_DIRECTOR', laboratoryId } })).map((r) => r.userId))]
    : []
  if (directors.length && !directors.includes(submitterId))
    return { status: 'PENDING_LAB_OPINION' as EventStatus, directors, comment: 'Proposition soumise : transmise au directeur du laboratoire pour avis.' }
  return { status: 'PENDING_N2' as EventStatus, directors: [] as string[], comment: 'Proposition soumise : transmise au doyen pour décision.' }
}

async function notifyAfterSubmit(eventId: string, actor: AuthContext, target: Awaited<ReturnType<typeof submissionTarget>>) {
  if (target.status !== 'PENDING_LAB_OPINION') return notifySubmitted(eventId, actor)
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { laboratory: true } })
  const href = `/espace/manifestations/${ev.id}`
  const dates = ev.startDate.getTime() === ev.endDate.getTime() ? fmtDate(ev.startDate) : `du ${fmtDate(ev.startDate)} au ${fmtDate(ev.endDate)}`
  await notifyMany([
    ...target.directors.map((userId) => ({
      userId,
      eventId: ev.id,
      type: 'event.avis.requested',
      title: 'Avis demandé sur une proposition',
      body: `« ${ev.title} » (${dates}) a été soumise par ${fullName(actor.user)} pour le ${ev.laboratory?.acronym ?? 'laboratoire'}. Consultez le dossier puis déposez votre avis officiel (PDF).`,
      href,
    })),
    {
      userId: ev.organizerId,
      eventId: ev.id,
      type: 'event.submitted',
      title: 'Proposition soumise',
      body: `« ${ev.title} » a bien été soumise le ${fmtDate(new Date())}. Elle est en attente de l’avis du directeur du laboratoire, puis de la décision du doyen.`,
      href,
    },
  ])
}

/**
 * Le dossier arrive chez le doyen (après l'avis du directeur de laboratoire, ou directement) : le doyen est saisi
 * pour décision ; le Rectorat et le Service des manifestations sont informés (consultation seule : la validation
 * finale du Rectorat n'est ouverte qu'après l'acceptation du doyen).
 */
async function notifySubmitted(eventId: string, actor: AuthContext, avisBy?: string) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { faculty: true } })
  const [deans, observers] = await Promise.all([
    prisma.userRole.findMany({ where: { role: 'DEAN', facultyId: ev.facultyId } }),
    prisma.userRole.findMany({ where: { role: { in: ['RECTORATE', 'EVENTS_OFFICE'] } } }),
  ])
  const who = fullName(actor.user)
  const dates = ev.startDate.getTime() === ev.endDate.getTime() ? fmtDate(ev.startDate) : `du ${fmtDate(ev.startDate)} au ${fmtDate(ev.endDate)}`
  const href = `/espace/manifestations/${ev.id}`
  await notifyMany([
    ...deans.map((d) => ({
      userId: d.userId,
      eventId: ev.id,
      type: 'event.submitted',
      title: 'Nouvelle proposition à valider',
      body: `« ${ev.title} » (${dates}) a été soumise par ${who}${avisBy ? `, avec l’avis du directeur de laboratoire (${avisBy})` : ''}. Examinez la proposition, le budget, les pièces jointes${avisBy ? ' et l’avis' : ''}, puis acceptez la demande ou refusez-la avec un motif.`,
      href,
    })),
    ...[...new Set(observers.map((o) => o.userId))].map((userId) => ({
      userId,
      eventId: ev.id,
      type: 'event.submitted.info',
      title: 'Nouvelle proposition soumise (pour information)',
      body: `« ${ev.title} » (${dates}, ${ev.faculty.name}) a été soumise par ${who}. Elle est en attente de la décision du doyen ; aucune décision n’est attendue de votre part à ce stade.`,
      href,
    })),
    {
      userId: ev.organizerId,
      eventId: ev.id,
      type: 'event.submitted',
      title: avisBy ? 'Avis du directeur de laboratoire reçu' : 'Proposition soumise',
      body: avisBy
        ? `L’avis du directeur de laboratoire (${avisBy}) a été versé au dossier « ${ev.title} ». La proposition est transmise au doyen pour décision.`
        : `« ${ev.title} » a bien été soumise le ${fmtDate(new Date())}. Elle est en attente de la décision du doyen.`,
      href,
    },
  ])
}

async function submitEvent(auth: AuthContext, id: string, ip?: string) {
  const ev = await loadEventOr404(id)
  if (!canManageEvent(auth, ev)) throw forbidden()
  if (!['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(ev.status)) throw conflict('Ce dossier a déjà été soumis.')
  assertSubmissionWindow(ev.startDate.toISOString().slice(0, 10), ev.timezone)
  const target = await submissionTarget(ev.laboratoryId, auth.user.id)
  // Transition conditionnelle (évite une double soumission concurrente)
  const res = await prisma.event.updateMany({ where: { id: ev.id, status: ev.status }, data: { status: target.status, submittedAt: new Date() } })
  if (res.count !== 1) throw conflict('Le statut du dossier a changé, rechargez la page.')
  await prisma.eventValidation.create({
    data: { eventId: ev.id, level: 'ORGANIZER', action: 'SUBMIT', fromStatus: ev.status, toStatus: target.status, actorId: auth.user.id, comment: target.comment },
  })
  await audit({ actorId: auth.user.id, action: 'event.submit', entity: 'event', entityId: ev.id, ip })
  await notifyAfterSubmit(ev.id, auth, target)
  return respondEvent(auth, ev.id)
}

route(
  eventsRouter,
  '/events',
  { method: 'post', path: '/:id/submit', tags: ['M1 · Manifestations'], summary: 'Soumettre le dossier (avis du directeur de laboratoire, puis décision du doyen)', auth: true },
  async ({ auth, params, req }) => submitEvent(auth, params.id, req.ip),
)

// ─────────────────────────── Circuit de validation : doyen → Rectorat ───────────────────────────

const decisionBody = z.object({
  decision: z.enum(['valider', 'refuser', 'corriger', 'approve', 'reject', 'request_changes']),
  comment: z.string().trim().max(4000).optional().default(''),
  relevance: z.coerce.number().int().min(1).max(5).optional(),
  resourcesNote: z.string().trim().max(2000).optional(),
  budgetAllocated: z.coerce.number().min(0).max(1e10).optional(),
  budgetCode: z.string().trim().max(40).regex(/^[A-Za-z0-9\-/]+$/, 'Code budgétaire : lettres, chiffres, « - » et « / » uniquement').optional(),
})

route(
  eventsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/validations',
    tags: ['M1 · Validation'],
    summary: 'Décision du doyen (accepter la demande) ou validation finale du Rectorat : valider, refuser (motif obligatoire) ou demander des corrections',
    auth: true,
    body: decisionBody,
  },
  async ({ auth, params, body, req }) => {
    const ev = await loadEventOr404(params.id)
    const action = ({ valider: 'APPROVE', approve: 'APPROVE', refuser: 'REJECT', reject: 'REJECT', corriger: 'REQUEST_CHANGES', request_changes: 'REQUEST_CHANGES' } as const)[body.decision]
    let level: 'N2_FACULTY' | 'N3_RECTORATE'
    if (ev.status === 'PENDING_N2') {
      if (!isDeanOf(auth, ev)) throw forbidden('Seul le doyen de la faculté concernée peut statuer sur cette demande.')
      level = 'N2_FACULTY'
    } else if (ev.status === 'PENDING_N3') {
      if (!isRectorate(auth)) throw forbidden('Seul le Rectorat peut prononcer la validation finale.')
      level = 'N3_RECTORATE'
    } else {
      throw conflict(`Aucune décision attendue : le dossier est au statut « ${eventStatusUi[ev.status]} ».`)
    }
    if (action !== 'APPROVE' && body.comment.length < 10) {
      throw unprocessable('Un motif d’au moins 10 caractères est obligatoire pour un refus ou une demande de correction.')
    }
    let budgetCode: string | undefined
    let budgetAllocated: number | undefined
    if (level === 'N3_RECTORATE' && action === 'APPROVE') {
      budgetAllocated = body.budgetAllocated ?? Number(ev.budgetRequested)
      budgetCode = body.budgetCode || `BUD-${ev.startDate.getUTCFullYear()}-${randomCode(5)}`
      if (await prisma.event.findFirst({ where: { budgetCode, id: { not: ev.id } } })) throw conflict('Ce code budgétaire est déjà attribué à une autre manifestation.')
    }
    const toStatus: EventStatus =
      action === 'REJECT' ? 'REJECTED' : action === 'REQUEST_CHANGES' ? 'CHANGES_REQUESTED' : level === 'N2_FACULTY' ? 'PENDING_N3' : 'APPROVED'

    await prisma.$transaction(async (tx) => {
      // Mise à jour conditionnelle : empêche deux décisions concurrentes sur le même dossier.
      const updated = await tx.event.updateMany({
        where: { id: ev.id, status: ev.status },
        data: {
          status: toStatus,
          ...(level === 'N2_FACULTY' && body.resourcesNote ? { resourcesNote: body.resourcesNote } : {}),
          ...(toStatus === 'APPROVED' ? { budgetAllocated, budgetCode, publishedAt: new Date() } : {}),
        },
      })
      if (updated.count !== 1) throw conflict('Une décision vient déjà d’être enregistrée sur ce dossier.')
      await tx.eventValidation.create({
        data: {
          eventId: ev.id,
          level,
          action,
          fromStatus: ev.status,
          toStatus,
          comment: body.comment || null,
          relevance: level === 'N2_FACULTY' ? body.relevance : undefined,
          resourcesNote: level === 'N2_FACULTY' ? body.resourcesNote : undefined,
          budgetAllocated,
          budgetCode,
          actorId: auth.user.id,
        },
      })
      await audit({ actorId: auth.user.id, action: `event.${level.toLowerCase()}.${action.toLowerCase()}`, entity: 'event', entityId: ev.id, metadata: { toStatus, budgetCode: budgetCode ?? null }, ip: req.ip }, tx)
    })

    // Notifications
    const levelLabel = level === 'N2_FACULTY' ? 'le doyen' : 'le Rectorat'
    const actionLabel =
      level === 'N2_FACULTY'
        ? { APPROVE: 'acceptée', REJECT: 'refusée', REQUEST_CHANGES: 'renvoyée pour corrections' }[action]
        : { APPROVE: 'validée définitivement', REJECT: 'refusée', REQUEST_CHANGES: 'renvoyée pour corrections' }[action]
    await notify({
      userId: ev.organizerId,
      eventId: ev.id,
      type: `event.${action.toLowerCase()}`,
      title: `Votre proposition a été ${actionLabel} par ${levelLabel}`,
      body:
        `« ${ev.title} » a été ${actionLabel} par ${levelLabel}${level === 'N2_FACULTY' && action === 'APPROVE' ? ' et transmise au Rectorat pour validation finale' : ''}.` +
        (body.comment ? `\nMotif / commentaire : ${body.comment}` : '') +
        (toStatus === 'APPROVED' ? `\nBudget alloué : ${budgetAllocated} DA — code budgétaire ${budgetCode}. La page publique est en ligne.` : ''),
      href: `/espace/manifestations/${ev.id}`,
    })
    if (action !== 'APPROVE') {
      // Parties prenantes du dossier : directeur(s) du laboratoire porteur et, pour une décision du Rectorat, le doyen
      const others = await prisma.userRole.findMany({
        where: {
          userId: { notIn: [ev.organizerId, auth.user.id] },
          OR: [
            ...(ev.laboratoryId ? [{ role: 'LAB_DIRECTOR' as const, laboratoryId: ev.laboratoryId }] : []),
            ...(level === 'N3_RECTORATE' ? [{ role: 'DEAN' as const, facultyId: ev.facultyId }] : []),
          ],
        },
      })
      await notifyMany(
        [...new Set(others.map((x) => x.userId))].map((userId) => ({
          userId,
          eventId: ev.id,
          type: `event.${action.toLowerCase()}.info`,
          title: `Proposition ${actionLabel} par ${levelLabel}`,
          body: `« ${ev.title} » a été ${actionLabel} par ${levelLabel}.${body.comment ? `\nMotif : ${body.comment}` : ''}`,
          href: `/espace/manifestations/${ev.id}`,
        })),
      )
    }
    if (toStatus === 'PENDING_N3') {
      const rect = await prisma.userRole.findMany({ where: { role: 'RECTORATE' } })
      await notifyMany(
        rect.map((r) => ({
          userId: r.userId,
          eventId: ev.id,
          type: 'event.pending_n3',
          title: 'Validation finale demandée',
          body: `« ${ev.title} » a été acceptée par le doyen. Votre validation finale (budget alloué et code budgétaire) est maintenant attendue.`,
          href: `/espace/manifestations/${ev.id}`,
        })),
      )
    }
    if (toStatus === 'APPROVED') {
      // Confirmation à l'organisateur et aux parties prenantes (doyen, Service des manifestations)
      const stakeholders = await prisma.userRole.findMany({
        where: { OR: [{ role: 'DEAN', facultyId: ev.facultyId }, { role: 'EVENTS_OFFICE' }], userId: { not: ev.organizerId } },
      })
      await notifyMany([
        {
          userId: ev.organizerId,
          eventId: ev.id,
          type: 'event.published',
          title: 'Manifestation validée et publiée',
          body: `« ${ev.title} » a reçu la validation finale du Rectorat. Elle est publiée sur la page d’accueil et dans la liste des manifestations.`,
          href: `/manifestations/${ev.slug}`,
        },
        ...[...new Set(stakeholders.map((x) => x.userId))].map((userId) => ({
          userId,
          eventId: ev.id,
          type: 'event.published',
          title: 'Manifestation validée et publiée',
          body: `« ${ev.title} » a reçu la validation finale du Rectorat (code budgétaire ${budgetCode}).`,
          href: `/manifestations/${ev.slug}`,
        })),
      ])
    }
    return respondEvent(auth, ev.id)
  },
)

/** Avis consultatif : chef de département. Ne change pas le statut. */
export function opinionLevel(auth: AuthContext | null, ev: { laboratoryId: string | null; departmentId: string | null }) {
  if (!auth) return null
  if (auth.scopes.some((s) => s.role === 'DEPARTMENT_HEAD' && s.departmentId && s.departmentId === ev.departmentId)) return 'N1_DEPARTMENT' as const
  return null
}

route(
  eventsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/opinions',
    tags: ['M1 · Validation'],
    summary: 'Avis consultatif du chef de département, versé au dossier',
    auth: true,
    status: 201,
    body: z.object({
      opinion: z.enum(['favorable', 'reserve', 'defavorable']),
      comment: z.string().trim().max(4000).optional().default(''),
    }),
  },
  async ({ auth, params, body, req }) => {
    const ev = await loadEventOr404(params.id)
    const level = opinionLevel(auth, ev)
    if (!level)
      throw forbidden(
        isLabDirectorOf(auth, ev)
          ? 'Le directeur du laboratoire dépose son avis officiel (PDF) depuis la rubrique « Avis » lorsque le dossier lui est transmis.'
          : 'Seul le chef du département concerné peut émettre un avis consultatif.',
      )
    if (!['PENDING_LAB_OPINION', 'PENDING_N2', 'PENDING_N3'].includes(ev.status)) throw conflict('Un avis ne peut être émis que pendant le circuit de validation.')
    if (body.opinion !== 'favorable' && body.comment.length < 10) throw badRequest('Un motif d’au moins 10 caractères est requis.')
    const label = { favorable: 'Avis favorable', reserve: 'Avis favorable avec réserves', defavorable: 'Avis défavorable' }[body.opinion]
    await prisma.eventValidation.create({
      data: { eventId: ev.id, level, action: 'OPINION', fromStatus: ev.status, toStatus: ev.status, actorId: auth.user.id, comment: body.comment ? `${label} — ${body.comment}` : `${label}.` },
    })
    await audit({ actorId: auth.user.id, action: 'event.opinion', entity: 'event', entityId: ev.id, metadata: { level, opinion: body.opinion }, ip: req.ip })
    await notify({
      userId: ev.organizerId,
      eventId: ev.id,
      type: 'event.opinion',
      title: `${label} — ${ev.title}`,
      body: body.comment || `${label} versé au dossier.`,
      href: `/espace/manifestations/${ev.id}`,
    })
    return respondEvent(auth, ev.id)
  },
)

route(
  eventsRouter,
  '/events',
  { method: 'get', path: '/:id/validations', tags: ['M1 · Validation'], summary: 'Historique horodaté du circuit de validation', auth: true },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    if (!(await canViewEventFile(auth, ev))) throw forbidden()
    const full = await loadFull(ev.id)
    return serializeEvent(full, { admin: true }).history
  },
)

// ─────────────────────────── Appel à communications & critères ───────────────────────────

route(
  eventsRouter,
  '/events',
  {
    method: 'put',
    path: '/:id/cfp',
    tags: ['M3 · Appel à communications'],
    summary: 'Configurer / publier l’appel à communications',
    auth: true,
    body: z.object({
      published: z.boolean(),
      openAt: z.union([dateStr, z.literal('')]).optional(),
      deadline: dateStr,
      reviewDeadline: z.union([dateStr, z.literal('')]).optional(),
      notificationDate: z.union([dateStr, z.literal('')]).optional(),
      acceptedFormats: z.array(z.enum(['application/pdf'])).min(1).default(['application/pdf']),
      maxFileSizeMb: z.coerce.number().int().min(1).max(20).default(10),
      instructions: z.string().trim().max(5000).optional(),
      reviewersPerSubmission: z.coerce.number().int().min(1).max(5).default(2),
    }),
  },
  async ({ auth, params, body, req }) => {
    const ev = await loadEventOr404(params.id)
    const member = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } })
    if (!canManageEvent(auth, ev) && member?.role !== 'PRESIDENT') throw forbidden()
    if (body.published && ev.status !== 'APPROVED') throw conflict('L’appel à communications ne peut être publié qu’après la validation du Rectorat.')
    await prisma.event.update({
      where: { id: ev.id },
      data: {
        cfpPublished: body.published,
        submissionOpenAt: optDate.parse(body.openAt) ?? null,
        submissionDeadline: optDate.parse(body.deadline),
        reviewDeadline: optDate.parse(body.reviewDeadline) ?? null,
        notificationDate: optDate.parse(body.notificationDate) ?? ev.notificationDate,
        acceptedFormats: body.acceptedFormats,
        maxFileSizeMb: body.maxFileSizeMb,
        submissionInstructions: body.instructions,
        reviewersPerSubmission: body.reviewersPerSubmission,
      },
    })
    await audit({ actorId: auth.user.id, action: 'event.cfp_update', entity: 'event', entityId: ev.id, metadata: body, ip: req.ip })
    return respondEvent(auth, ev.id)
  },
)

route(
  eventsRouter,
  '/events',
  {
    method: 'put',
    path: '/:id/criteria',
    tags: ['M3 · Évaluation'],
    summary: 'Configurer les critères d’évaluation pondérés (somme des poids = 100)',
    auth: true,
    body: z.object({
      criteria: z
        .array(z.object({ key: z.string().regex(/^[a-z_]{2,30}$/), label: z.string().trim().min(2).max(120), weight: z.coerce.number().positive().max(100), maxScore: z.coerce.number().int().min(2).max(20).default(5) }))
        .min(1)
        .max(10),
    }),
  },
  async ({ auth, params, body }) => {
    const ev = await loadEventOr404(params.id)
    const member = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } })
    if (!canManageEvent(auth, ev) && member?.role !== 'PRESIDENT') throw forbidden()
    const total = body.criteria.reduce((s, c) => s + c.weight, 0)
    if (Math.abs(total - 100) > 0.01) throw unprocessable(`La somme des poids doit être égale à 100 (actuellement ${total}).`)
    const used = await prisma.evaluation.count({ where: { assignment: { submission: { eventId: ev.id } } } })
    if (used > 0) throw conflict('Des évaluations ont déjà été rendues : les critères ne peuvent plus être modifiés.')
    await prisma.$transaction([
      prisma.evaluationCriterion.deleteMany({ where: { eventId: ev.id } }),
      prisma.evaluationCriterion.createMany({ data: body.criteria.map((c, i) => ({ ...c, eventId: ev.id, position: i })) }),
    ])
    return respondEvent(auth, ev.id)
  },
)

// ─────────────────────────── Pièces justificatives ───────────────────────────

const docUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: Math.min(10, config.maxUploadMb) * 1024 * 1024, files: 5 } })
const DOC_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
]

route(
  eventsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/documents',
    tags: ['M1 · Manifestations'],
    summary: 'Joindre des pièces justificatives au dossier (PDF, DOCX, XLSX — 10 Mo max.)',
    auth: true,
    multipart: true,
    pre: [docUpload.array('files', 5)],
    status: 201,
  },
  async ({ auth, params, req }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageEvent(auth, ev)) throw forbidden()
    const files = (req.files as Express.Multer.File[] | undefined) ?? []
    if (!files.length) throw badRequest('Aucun fichier reçu.')
    for (const f of files) {
      if (!DOC_TYPES.includes(f.mimetype)) throw badRequest(`Type de fichier non accepté : ${f.originalname}`)
      const stored = await saveFile({ buffer: f.buffer, originalName: f.originalname, mimeType: f.mimetype, ownerId: auth.user.id, folder: 'event-documents' })
      await prisma.eventDocument.create({ data: { eventId: ev.id, fileId: stored.id, name: f.originalname } })
    }
    return respondEvent(auth, ev.id)
  },
)

route(
  eventsRouter,
  '/events',
  { method: 'get', path: '/:id/documents/:docId', tags: ['M1 · Manifestations'], summary: 'Télécharger une pièce justificative', auth: true },
  async ({ auth, params, res }) => {
    const ev = await loadEventOr404(params.id)
    if (!(await canViewEventFile(auth, ev)) || ev.status === 'APPROVED' && !canManageEvent(auth, ev) && !isDeanOf(auth, ev) && !isRectorate(auth)) throw forbidden()
    const doc = await prisma.eventDocument.findFirst({ where: { id: params.docId, eventId: ev.id }, include: { file: true } })
    if (!doc) throw notFound()
    res.setHeader('Content-Type', doc.file.mimeType)
    res.setHeader('Content-Disposition', contentDisposition(doc.name))
    res.send(await readFile(doc.file.storageKey))
  },
)

route(
  eventsRouter,
  '/events',
  { method: 'delete', path: '/:id/documents/:docId', tags: ['M1 · Manifestations'], summary: 'Retirer une pièce justificative', auth: true },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageEvent(auth, ev) || ['PENDING_LAB_OPINION', 'PENDING_N2', 'PENDING_N3'].includes(ev.status)) throw forbidden()
    await prisma.eventDocument.deleteMany({ where: { id: params.docId, eventId: ev.id } })
    return respondEvent(auth, ev.id)
  },
)

// ─────────────────────────── Avis du directeur de laboratoire ───────────────────────────

const avisUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: Math.min(10, config.maxUploadMb) * 1024 * 1024, files: 1 } })
const AVIS_OPINIONS = { favorable: 'FAVORABLE', reserve: 'RESERVE', defavorable: 'DEFAVORABLE' } as const

route(
  eventsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/avis',
    tags: ['M1 · Validation'],
    summary: 'Avis officiel du directeur du laboratoire porteur (PDF signé), puis transmission au doyen',
    auth: true,
    multipart: true,
    pre: [avisUpload.single('file')],
    status: 201,
  },
  async ({ auth, params, req }) => {
    const ev = await loadEventOr404(params.id)
    if (!isLabDirectorOf(auth, ev) || ev.organizerId === auth.user.id)
      throw forbidden('Seul le directeur du laboratoire porteur peut déposer l’avis sur cette proposition.')
    if (ev.status !== 'PENDING_LAB_OPINION') throw conflict('Le dossier n’est pas en attente de l’avis du directeur de laboratoire.')
    const parsed = z
      .object({ opinion: z.enum(['favorable', 'reserve', 'defavorable']), comment: z.string().trim().max(4000).optional().default('') })
      .safeParse(req.body ?? {})
    if (!parsed.success) throw badRequest('Indiquez le sens de l’avis (favorable, avec réserves ou défavorable).')
    const { opinion, comment } = parsed.data
    if (opinion !== 'favorable' && comment.length < 10) throw badRequest('Un motif d’au moins 10 caractères est requis pour un avis réservé ou défavorable.')
    const label = avisLabel[AVIS_OPINIONS[opinion]]
    // Le PDF signé est facultatif : sans document joint, la plateforme établit l'avis (PDF) à partir de la saisie.
    let f = req.file as Express.Multer.File | undefined
    if (f && (f.mimetype !== 'application/pdf' || f.buffer.subarray(0, 5).toString('latin1') !== '%PDF-'))
      throw badRequest('L’avis doit être un document PDF.')
    if (!f) {
      const full = await prisma.event.findUniqueOrThrow({ where: { id: ev.id }, include: { laboratory: true, organizer: true } })
      const buffer = await labAvisPdf({
        event: full.title,
        eventDates: fmtRange(full.startDate, full.endDate),
        laboratory: full.laboratory ? `${full.laboratory.name} (${full.laboratory.acronym})` : '—',
        organizer: full.responsibleName || fullName(full.organizer),
        director: fullName(auth.user),
        opinion: label,
        comment: comment || null,
        issuedAt: new Date(),
      })
      f = { buffer, originalname: `avis-directeur-${full.laboratory?.acronym ?? 'laboratoire'}.pdf`, mimetype: 'application/pdf' } as Express.Multer.File
    }
    const stored = await saveFile({ buffer: f.buffer, originalName: f.originalname, mimeType: 'application/pdf', ownerId: auth.user.id, folder: 'event-avis' })
    await prisma.$transaction(async (tx) => {
      // Transition conditionnelle : un seul avis fait avancer le dossier (double envoi concurrent refusé)
      const moved = await tx.event.updateMany({ where: { id: ev.id, status: 'PENDING_LAB_OPINION' }, data: { status: 'PENDING_N2' } })
      if (moved.count !== 1) throw conflict('Le statut du dossier a changé, rechargez la page.')
      await tx.eventAvis.create({ data: { eventId: ev.id, fileId: stored.id, authorId: auth.user.id, opinion: AVIS_OPINIONS[opinion], comment: comment || null } })
      await tx.eventValidation.create({
        data: {
          eventId: ev.id,
          level: 'N4_LAB',
          action: 'OPINION',
          fromStatus: 'PENDING_LAB_OPINION',
          toStatus: 'PENDING_N2',
          actorId: auth.user.id,
          comment: `${label} (document « ${f.originalname} »)${comment ? ` — ${comment}` : ''}. Dossier transmis au doyen.`,
        },
      })
    })
    await audit({ actorId: auth.user.id, action: 'event.avis', entity: 'event', entityId: ev.id, metadata: { opinion, fileId: stored.id }, ip: req.ip })
    await notifySubmitted(ev.id, auth, label.toLowerCase())
    return respondEvent(auth, ev.id)
  },
)

route(
  eventsRouter,
  '/events',
  { method: 'get', path: '/:id/avis/:avisId/file', tags: ['M1 · Validation'], summary: 'Télécharger l’avis du directeur de laboratoire (PDF)', auth: true },
  async ({ auth, params, res }) => {
    const ev = await loadEventOr404(params.id)
    if (!canDownloadProposal(auth, ev)) throw forbidden()
    const avis = await prisma.eventAvis.findFirst({ where: { id: params.avisId, eventId: ev.id }, include: { file: true } })
    if (!avis) throw notFound()
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(avis.file.originalName))
    res.setHeader('Cache-Control', 'no-store')
    res.send(await readFile(avis.file.storageKey))
  },
)

/** Organisateur, doyen de la faculté, Rectorat, service des manifestations, chef du département concerné. */
export function canDownloadProposal(auth: AuthContext | null, ev: { id: string; organizerId: string; laboratoryId: string | null; facultyId: string; departmentId: string | null; status: EventStatus }) {
  if (!auth) return false
  if (canManageEvent(auth, ev)) return true
  if (ev.status === 'DRAFT') return false
  return isDeanOf(auth, ev) || isRectorate(auth) || isEventsOffice(auth) || auth.scopes.some((s) => s.role === 'DEPARTMENT_HEAD' && !!ev.departmentId && s.departmentId === ev.departmentId)
}

route(
  eventsRouter,
  '/events',
  {
    method: 'get',
    path: '/:id/proposal.pdf',
    tags: ['M1 · Manifestations'],
    summary: 'Fiche de proposition (PDF imprimable) : informations, budget détaillé, informations administratives',
    auth: true,
    produces: 'pdf',
  },
  async ({ auth, params, res }) => {
    const ev = await loadFull(params.id)
    if (!canDownloadProposal(auth, ev)) throw forbidden()
    const organizer = await prisma.user.findUniqueOrThrow({ where: { id: ev.organizerId }, select: { firstName: true, lastName: true, title: true, matricule: true, email: true } })
    const lines = (Array.isArray(ev.budgetLines) ? ev.budgetLines : []) as Array<{ category: string; label: string; amount: number }>
    const pdf = await proposalPdf({
      reference: `PM-${ev.startDate.getUTCFullYear()}-${ev.id.slice(-6).toUpperCase()}`,
      statusLabel: eventStatusLabel[ev.status],
      title: ev.title,
      titleEn: ev.titleEn,
      type: Object.entries(eventTypeFromLabel).find(([, v]) => v === ev.type)?.[0] ?? ev.type,
      dates: fmtRange(ev.startDate, ev.endDate),
      location: ev.location,
      isInternational: ev.isInternational,
      organizer: fullName(organizer),
      organizerMatricule: organizer.matricule,
      organizerEmail: organizer.email,
      responsible: ev.responsibleName,
      structure: ev.laboratory ? `${ev.laboratory.name} (${ev.laboratory.acronym})` : (ev.laboratoryOther ?? '—'),
      faculty: ev.faculty.name,
      department: ev.department?.name,
      contactEmail: ev.contactEmail,
      description: ev.description,
      objectives: ev.objectives,
      themes: ev.themes.map((t) => t.name),
      submissionDeadline: ev.submissionDeadline,
      registrationDeadline: ev.registrationDeadline,
      submittedAt: ev.submittedAt,
      budgetLines: lines.map((l) => ({ ...l, amount: Number(l.amount) })),
      budgetTotal: Number(ev.budgetRequested),
      budgetAllocated: ev.budgetAllocated != null ? Number(ev.budgetAllocated) : null,
      budgetCode: ev.budgetCode,
      fees: ev.fees.map((f) => ({ label: categoryLabelFr[f.category], amount: Number(f.amount) })),
      attachments: ev.attachments.map((a) => a.name),
      history: ev.validations.map((v) => ({ at: v.createdAt, actor: fullName(v.actor), level: levelUi[v.level], action: actionUi[v.action], comment: v.comment })),
      generatedAt: new Date(),
    })
    await audit({ actorId: auth!.user.id, action: 'event.proposal_pdf', entity: 'event', entityId: ev.id })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`proposition-${ev.slug}.pdf`, true))
    res.setHeader('Cache-Control', 'no-store')
    res.send(pdf)
  },
)
