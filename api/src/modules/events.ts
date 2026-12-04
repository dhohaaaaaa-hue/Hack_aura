import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import type { CurrentUser } from '../lib/auth.js'
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../lib/errors.js'
import { day, fullName, num, randomCode, slugify } from '../lib/format.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { isEventOver } from '../lib/format.js'
import { assertRead, canManage, canPropose, canSeeRegistrations } from '../lib/rbac.js'
import type { Event, EventStatus, Prisma } from '../generated/prisma/client.js'

export const eventsRouter = Router()

export const TYPE_LABELS = {
  NATIONAL_CONFERENCE: 'Conférence nationale',
  INTERNATIONAL_CONFERENCE: 'Conférence internationale',
  STUDY_DAY: 'Journée d’étude',
  WORKSHOP: 'Workshop',
  SEMINAR: 'Séminaire',
} as const

export const eventInclude = {
  organizer: { select: { id: true, firstName: true, lastName: true, email: true } },
  laboratory: { select: { name: true, code: true } },
  department: { select: { name: true } },
  faculty: { select: { name: true } },
  themes: { orderBy: { position: 'asc' } },
  fees: true,
  validations: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { firstName: true, lastName: true } } } },
  committee: { include: { user: { include: { institution: true } } }, orderBy: { createdAt: 'asc' } },
  criteria: { orderBy: { position: 'asc' } },
} satisfies Prisma.EventInclude

type FullEvent = Prisma.EventGetPayload<{ include: typeof eventInclude }>

export function serializeEvent(ev: FullEvent, user: CurrentUser | null) {
  const manage = !!user && canManage(user, ev)
  const fee = (c: string) => num(ev.fees.find((f) => f.category === c)?.amount) ?? 0
  return {
    id: ev.id,
    slug: ev.slug,
    type: ev.type,
    typeLabel: TYPE_LABELS[ev.type],
    title: ev.title,
    titleEn: ev.titleEn,
    description: ev.description,
    descriptionEn: ev.descriptionEn,
    objectives: ev.objectives,
    resources: ev.resources,
    location: ev.location,
    startDate: day(ev.startDate),
    endDate: day(ev.endDate),
    budgetEstimated: num(ev.budgetEstimated),
    budgetAllocated: num(ev.budgetAllocated),
    budgetCode: ev.budgetCode,
    status: ev.status,
    rejectionReason: ev.rejectionReason,
    organizer: { id: ev.organizer.id, name: fullName(ev.organizer), email: ev.organizer.email },
    laboratory: ev.laboratory?.name ?? null,
    laboratoryCode: ev.laboratory?.code ?? null,
    department: ev.department?.name ?? null,
    faculty: ev.faculty.name,
    themes: ev.themes.map((t) => ({ id: t.id, name: t.name })),
    fees: { PRESENTER: fee('PRESENTER'), ATTENDEE: fee('ATTENDEE'), STUDENT: fee('STUDENT') },
    cfp: {
      open: ev.cfpOpen,
      format: ev.submissionFormat,
      submissionDeadline: ev.submissionDeadline,
      reviewDeadline: ev.reviewDeadline,
      notificationDate: day(ev.notificationDate),
      registrationDeadline: day(ev.registrationDeadline),
      reviewersPerSubmission: ev.reviewersPerSubmission,
    },
    program: ev.program,
    criteria: ev.criteria.map((c) => ({ id: c.id, label: c.label, weight: c.weight })),
    committee: ev.committee.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: fullName(m.user),
      email: manage ? m.user.email : undefined,
      institution: m.user.institution.name,
      role: m.role,
      isExternal: m.isExternal,
      invitationPending: manage ? !m.user.passwordHash : undefined,
    })),
    timeline: {
      createdAt: ev.createdAt,
      submittedAt: ev.submittedAt,
      publishedAt: ev.publishedAt,
      validations: ev.validations.map((v) => ({
        level: v.level,
        decision: v.decision,
        opinion: v.opinion,
        scientificValue: v.scientificValue,
        resourcesNote: v.resourcesNote,
        budgetAllocated: num(v.budgetAllocated),
        budgetCode: v.budgetCode,
        actor: fullName(v.actor),
        at: v.createdAt,
      })),
    },
    permissions: user
      ? {
          manage,
          edit: manage && (ev.status === 'DRAFT' || ev.status === 'REJECTED'),
          submit: manage && (ev.status === 'DRAFT' || ev.status === 'REJECTED'),
          validateN2: ev.status === 'PENDING_N2' && user.profile === 'N2_FACULTY' && user.facultyId === ev.facultyId,
          validateN3: ev.status === 'PENDING_N3' && user.profile === 'N3_RECTORATE',
          registrations: canSeeRegistrations(user, ev),
          issueCertificates: manage && ev.status === 'APPROVED' && isEventOver(ev),
        }
      : undefined,
  }
}

export async function loadEvent(id: string) {
  const ev = await prisma.event.findFirst({ where: { OR: [{ id }, { slug: id }] }, include: eventInclude })
  if (!ev) throw notFound('Événement introuvable.')
  return ev
}

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue (AAAA-MM-JJ).')

const eventBody = z
  .object({
    type: z.enum(['NATIONAL_CONFERENCE', 'INTERNATIONAL_CONFERENCE', 'STUDY_DAY', 'WORKSHOP', 'SEMINAR'], { message: 'Type d’événement invalide.' }),
    title: z.string().trim().min(8, 'Le titre doit contenir au moins 8 caractères.').max(200),
    titleEn: z.string().trim().max(200).optional().nullable(),
    description: z.string().trim().min(30, 'La présentation doit contenir au moins 30 caractères.').max(5000),
    descriptionEn: z.string().trim().max(5000).optional().nullable(),
    objectives: z.string().trim().min(10, 'Précisez les objectifs (10 caractères minimum).').max(3000),
    resources: z.string().trim().max(2000).default(''),
    location: z.string().trim().min(3, 'Indiquez le lieu.').max(200),
    startDate: isoDay,
    endDate: isoDay,
    budgetEstimated: z.coerce.number().min(0, 'Le budget ne peut pas être négatif.').max(100_000_000),
    themes: z.array(z.string().trim().min(2).max(150)).min(1, 'Au moins un thème.').max(12),
    fees: z.object({ PRESENTER: z.coerce.number().min(0), ATTENDEE: z.coerce.number().min(0), STUDENT: z.coerce.number().min(0) }),
    laboratoryId: z.string().optional().nullable(),
  })
  .refine((b) => b.endDate >= b.startDate, { path: ['endDate'], message: 'La date de fin précède la date de début.' })

async function structureFor(user: CurrentUser, laboratoryId?: string | null) {
  const labId = laboratoryId ?? user.laboratoryId
  if (labId) {
    const lab = await prisma.laboratory.findUnique({ where: { id: labId }, include: { department: true } })
    if (!lab) throw badRequest('Laboratoire inconnu.')
    return { laboratoryId: lab.id, departmentId: lab.departmentId, facultyId: lab.department.facultyId }
  }
  if (!user.facultyId) throw unprocessable('Votre compte n’est rattaché à aucune faculté : choisissez un laboratoire.')
  return { laboratoryId: null, departmentId: user.departmentId, facultyId: user.facultyId }
}

function eventData(b: z.infer<typeof eventBody>) {
  return {
    type: b.type,
    title: b.title,
    titleEn: b.titleEn || null,
    description: b.description,
    descriptionEn: b.descriptionEn || null,
    objectives: b.objectives,
    resources: b.resources,
    location: b.location,
    startDate: new Date(b.startDate),
    endDate: new Date(b.endDate),
    budgetEstimated: b.budgetEstimated,
  }
}

async function uniqueSlug(title: string, year: number) {
  const base = `${slugify(title)}-${year}`
  for (let i = 0; ; i++) {
    const s = i ? `${base}-${i + 1}` : base
    if (!(await prisma.event.findUnique({ where: { slug: s } }))) return s
  }
}

// ───────── Liste et détail ─────────

route(
  eventsRouter,
  {
    method: 'get',
    path: '/events',
    tag: 'M1 · Événements',
    summary: 'Événements visibles selon le profil (organisateur : les siens ; N2 : sa faculté ; N3 : tous ; N1 : son département ; ATS : validés)',
    auth: true,
    query: z.object({ status: z.string().optional() }),
  },
  async ({ user, query }) => {
    const or: Prisma.EventWhereInput[] = [{ organizerId: user.id }, { committee: { some: { userId: user.id } } }]
    if (user.profile === 'N4_LAB_DIRECTOR' && user.laboratoryId) or.push({ laboratoryId: user.laboratoryId })
    if (user.profile === 'N2_FACULTY') or.push({ facultyId: user.facultyId ?? '-', status: { not: 'DRAFT' } })
    if (user.profile === 'N3_RECTORATE' || user.profile === 'ADMIN') or.push({ status: { not: 'DRAFT' } })
    if (user.profile === 'N1_DEPARTMENT') or.push({ departmentId: user.departmentId ?? '-', status: { not: 'DRAFT' } })
    if (user.profile === 'A3_ATS') or.push({ status: 'APPROVED' })
    const rows = await prisma.event.findMany({
      where: { OR: or, ...(query.status ? { status: query.status as EventStatus } : {}) },
      include: eventInclude,
      orderBy: { startDate: 'asc' },
    })
    return rows.map((e) => serializeEvent(e, user))
  },
)

route(eventsRouter, { method: 'get', path: '/events/:id', tag: 'M1 · Événements', summary: 'Dossier complet d’un événement, avec sa timeline de validation', auth: true }, async ({ user, params }) => {
  const ev = await loadEvent(params.id)
  await assertRead(user, ev)
  return serializeEvent(ev, user)
})

// ───────── Proposition (EV-01) ─────────

route(
  eventsRouter,
  { method: 'post', path: '/events', tag: 'M1 · Événements', summary: 'Créer une proposition (brouillon) — A2 enseignant ou N4 directeur de laboratoire', auth: true, body: eventBody, status: 201 },
  async ({ user, body }) => {
    if (!canPropose(user)) throw forbidden('Seuls les enseignants (A2) et les directeurs de laboratoire (N4) proposent un événement.')
    const structure = await structureFor(user, body.laboratoryId)
    const ev = await prisma.event.create({
      data: {
        ...eventData(body),
        ...structure,
        slug: await uniqueSlug(body.title, Number(body.startDate.slice(0, 4))),
        organizerId: user.id,
        themes: { create: body.themes.map((name, position) => ({ name, position })) },
        fees: { create: (['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((category) => ({ category, amount: body.fees[category] })) },
      },
    })
    await log({ actorId: user.id, action: 'event.created', entity: 'event', entityId: ev.id, data: { title: ev.title } })
    return serializeEvent(await loadEvent(ev.id), user)
  },
)

route(
  eventsRouter,
  { method: 'put', path: '/events/:id', tag: 'M1 · Événements', summary: 'Modifier un brouillon ou un dossier refusé', auth: true, body: eventBody },
  async ({ user, params, body }) => {
    const ev = await loadEvent(params.id)
    if (!canManage(user, ev)) throw forbidden()
    if (ev.status !== 'DRAFT' && ev.status !== 'REJECTED') throw conflict('Le dossier est en cours de validation ou validé : il ne peut plus être modifié.')
    await prisma.$transaction(async (tx) => {
      await tx.event.update({ where: { id: ev.id }, data: { ...eventData(body), ...(await structureFor(user, body.laboratoryId ?? ev.laboratoryId)) } })
      const keep = body.themes
      await tx.theme.deleteMany({ where: { eventId: ev.id, name: { notIn: keep }, submissions: { none: {} } } })
      for (const [position, name] of keep.entries()) {
        await tx.theme.upsert({ where: { eventId_name: { eventId: ev.id, name } }, update: { position }, create: { eventId: ev.id, name, position } })
      }
      for (const category of ['PRESENTER', 'ATTENDEE', 'STUDENT'] as const) {
        await tx.fee.upsert({ where: { eventId_category: { eventId: ev.id, category } }, update: { amount: body.fees[category] }, create: { eventId: ev.id, category, amount: body.fees[category] } })
      }
    })
    await log({ actorId: user.id, action: 'event.updated', entity: 'event', entityId: ev.id })
    return serializeEvent(await loadEvent(ev.id), user)
  },
)

route(
  eventsRouter,
  { method: 'post', path: '/events/:id/submit', tag: 'M1 · Événements', summary: 'Soumettre la proposition au doyen (N2) — accusé de réception horodaté (W1.1)', auth: true },
  async ({ user, params }) => {
    const ev = await loadEvent(params.id)
    if (!canManage(user, ev)) throw forbidden()
    if (ev.status !== 'DRAFT' && ev.status !== 'REJECTED') throw conflict('Ce dossier a déjà été soumis.')
    const submittedAt = new Date()
    await prisma.event.update({ where: { id: ev.id }, data: { status: 'PENDING_N2', submittedAt, rejectionReason: null } })
    await log({ actorId: user.id, action: 'event.submitted', entity: 'event', entityId: ev.id })
    await notify({ userId: user.id, email: user.email, subject: `Accusé de réception — ${ev.title}`, body: `Votre proposition a été reçue le ${submittedAt.toLocaleString('fr-FR', { timeZone: 'Africa/Algiers' })} et transmise au doyen (N2).`, link: `/espace/evenements/${ev.id}` })
    const deans = await prisma.user.findMany({ where: { profile: 'N2_FACULTY', facultyId: ev.facultyId, active: true } })
    for (const d of deans) await notify({ userId: d.id, email: d.email, subject: `Proposition à examiner — ${ev.title}`, body: `${fullName(ev.organizer)} soumet « ${ev.title} ». Avis attendu sur l’intérêt scientifique et les ressources.`, link: `/espace/evenements/${ev.id}` })
    return { ...serializeEvent(await loadEvent(ev.id), user), acknowledgment: { receivedAt: submittedAt } }
  },
)

// ───────── Validation N2 puis N3 (EV-02, W1) ─────────

const validationBody = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  opinion: z.string().trim().min(10, 'Un avis motivé d’au moins 10 caractères est obligatoire.').max(3000),
  scientificValue: z.coerce.number().int().min(1).max(5).optional(),
  resourcesNote: z.string().trim().max(2000).optional(),
  budgetAllocated: z.coerce.number().min(0).max(100_000_000).optional(),
})

async function budgetCode(ev: Event) {
  const fac = await prisma.faculty.findUniqueOrThrow({ where: { id: ev.facultyId } })
  const facCode = fac.name.split(/[\s’']+/).filter((w) => /^[A-ZÉ]/.test(w)).map((w) => w[0]).join('').normalize('NFD').replace(/[^A-Z]/g, '').slice(0, 4) || 'FAC'
  for (;;) {
    const code = `R6-${ev.startDate.getUTCFullYear()}-${facCode}-${randomCode(4)}`
    if (!(await prisma.event.findUnique({ where: { budgetCode: code } }))) return code
  }
}

route(
  eventsRouter,
  {
    method: 'post',
    path: '/events/:id/validations',
    tag: 'M1 · Événements',
    summary: 'Décision N2 (intérêt scientifique, ressources) ou N3 (budget alloué, code budgétaire généré). Un refus renvoie le dossier à l’organisateur avec le motif.',
    auth: true,
    body: validationBody,
  },
  async ({ user, params, body }) => {
    const ev = await loadEvent(params.id)
    let level: 'N2' | 'N3'
    if (ev.status === 'PENDING_N2') {
      if (user.profile !== 'N2_FACULTY' || user.facultyId !== ev.facultyId) throw forbidden('Cette étape revient au doyen de la faculté (N2).')
      if (body.decision === 'APPROVED' && !body.scientificValue) throw badRequest('Évaluez l’intérêt scientifique (1 à 5).')
      level = 'N2'
    } else if (ev.status === 'PENDING_N3') {
      if (user.profile !== 'N3_RECTORATE') throw forbidden('Cette étape revient au rectorat (N3).')
      if (body.decision === 'APPROVED' && body.budgetAllocated === undefined) throw badRequest('Indiquez le budget alloué.')
      level = 'N3'
    } else {
      throw conflict('Ce dossier n’attend pas de validation.')
    }

    const approved = body.decision === 'APPROVED'
    const code = level === 'N3' && approved ? await budgetCode(ev) : undefined
    const nextStatus: EventStatus = !approved ? 'REJECTED' : level === 'N2' ? 'PENDING_N3' : 'APPROVED'
    await prisma.$transaction(async (tx) => {
      await tx.validation.create({
        data: {
          eventId: ev.id,
          level,
          decision: body.decision,
          opinion: body.opinion,
          scientificValue: level === 'N2' ? body.scientificValue : null,
          resourcesNote: level === 'N2' ? body.resourcesNote : null,
          budgetAllocated: level === 'N3' && approved ? body.budgetAllocated : null,
          budgetCode: code,
          actorId: user.id,
        },
      })
      await tx.event.update({
        where: { id: ev.id },
        data: {
          status: nextStatus,
          rejectionReason: approved ? null : body.opinion,
          ...(code ? { budgetAllocated: body.budgetAllocated, budgetCode: code, publishedAt: new Date() } : {}),
        },
      })
      await log({ actorId: user.id, action: `event.${level.toLowerCase()}.${approved ? 'approved' : 'rejected'}`, entity: 'event', entityId: ev.id, data: { opinion: body.opinion, budgetAllocated: body.budgetAllocated ?? null, budgetCode: code ?? null } }, tx)
    })

    const org = ev.organizer
    if (!approved) {
      await notify({ userId: org.id, email: org.email, subject: `Proposition refusée (${level}) — ${ev.title}`, body: `Motif : ${body.opinion}\n\nVous pouvez modifier le dossier et le soumettre de nouveau.`, link: `/espace/evenements/${ev.id}` })
    } else if (level === 'N2') {
      await notify({ userId: org.id, email: org.email, subject: `Avis favorable du doyen — ${ev.title}`, body: 'Le dossier est transmis au rectorat (N3) pour la validation du budget.', link: `/espace/evenements/${ev.id}` })
      for (const r of await prisma.user.findMany({ where: { profile: 'N3_RECTORATE', active: true } })) {
        await notify({ userId: r.id, email: r.email, subject: `Budget à valider — ${ev.title}`, body: `Budget prévisionnel : ${num(ev.budgetEstimated)} DA.`, link: `/espace/evenements/${ev.id}` })
      }
    } else {
      await notify({ userId: org.id, email: org.email, subject: `Événement validé — ${ev.title}`, body: `Budget alloué : ${body.budgetAllocated} DA. Code budgétaire : ${code}. La page publique est en ligne.`, link: `/evenements/${ev.slug}` })
    }
    return serializeEvent(await loadEvent(ev.id), user)
  },
)

route(eventsRouter, { method: 'get', path: '/validations/pending', tag: 'M1 · Événements', summary: 'Dossiers qui attendent ma décision (N2 ou N3)', auth: true }, async ({ user }) => {
  const where: Prisma.EventWhereInput =
    user.profile === 'N2_FACULTY' ? { status: 'PENDING_N2', facultyId: user.facultyId ?? '-' } : user.profile === 'N3_RECTORATE' ? { status: 'PENDING_N3' } : { id: '-' }
  const rows = await prisma.event.findMany({ where, include: eventInclude, orderBy: { submittedAt: 'asc' } })
  return rows.map((e) => serializeEvent(e, user))
})
