import { Router, type Request } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { fullName, hasRole, randomToken, sha256, type AuthContext } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { randomCode } from '../common/codes.js'
import { badRequest, conflict, forbidden, HttpError, notFound, unprocessable } from '../common/errors.js'
import { paginate, paged, paginationQuery, route } from '../common/http.js'
import { notify } from '../common/notify.js'
import { badgePdf, certificatePdf, fmtRange, receiptPdf } from '../common/pdf.js'
import { CERTIFICATE_NOT_YET, eventHasEnded, localToday } from '../common/event-time.js'
import { priceLine, resolvePrice } from '../common/pricing.js'
import { canManageAttendance, canManageEvent, isEventsOffice, loadEventOr404 } from '../common/permissions.js'
import { prisma } from '../common/prisma.js'
import {
  categoryFromUi,
  categoryLabel,
  categoryUi,
  endOfDay,
  eventTypeLabel,
  providerLabel,
  registrationInclude,
  serializeRegistration,
  type RegistrationWithAll,
} from '../common/serializers.js'
import { contentDisposition } from '../common/storage.js'
import { config } from '../config.js'
import type { Prisma } from '../generated/prisma/client.js'
import { ensureDocuments, pay, settle, TEST_CARDS, webhookSignature } from './payments.js'

export const registrationsRouter = Router()

const publicLimiter = rateLimit({ windowMs: 60_000, limit: config.isTest ? 10_000 : 30, standardHeaders: 'draft-8', legacyHeaders: false })

// ─────────── Accès : compte propriétaire, jeton d'accès (sans compte) ou personnel habilité ───────────

type Access = 'owner' | 'staff'

function tokenFrom(req: Request) {
  return (req.get('x-registration-token') ?? (typeof req.query.token === 'string' ? req.query.token : undefined))?.trim()
}

async function loadRegistration(ref: string) {
  const r = await prisma.registration.findFirst({ where: { OR: [{ id: ref }, { reference: ref }] }, include: registrationInclude })
  if (!r) throw notFound('Inscription introuvable.')
  return r
}

async function accessTo(req: Request, auth: AuthContext | null, r: RegistrationWithAll): Promise<Access | null> {
  if (auth && (r.userId === auth.user.id || (!r.userId && !!auth.user.email && r.email.toLowerCase() === auth.user.email.toLowerCase()))) return 'owner'
  const token = tokenFrom(req)
  if (token && sha256(token) === r.accessTokenHash) return 'owner'
  if (auth) {
    const ev = await prisma.event.findUniqueOrThrow({ where: { id: r.eventId } })
    if (canManageAttendance(auth, ev)) return 'staff'
  }
  return null
}

async function respond(req: Request, auth: AuthContext | null, ref: string) {
  const r = await loadRegistration(ref)
  const access = await accessTo(req, auth, r)
  if (!access) throw forbidden('Accès refusé à cette inscription.')
  return serializeRegistration(r, { includeQr: true })
}

// ─────────── Inscription (sans compte possible) ───────────

route(
  registrationsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/registrations',
    tags: ['M4 · Inscriptions'],
    summary: 'S’inscrire à une manifestation (compte facultatif). Renvoie un jeton d’accès pour les participants sans compte.',
    auth: false,
    pre: [publicLimiter],
    status: 201,
    body: z.object({
      firstName: z.string().trim().min(1).max(80).optional(),
      lastName: z.string().trim().min(1).max(80).optional(),
      email: z.string().trim().toLowerCase().email().optional(),
      phone: z.string().trim().max(30).optional(),
      institution: z.string().trim().min(2).max(200),
      category: z.enum(['communicant', 'auditeur', 'etudiant', 'personnel']),
      /** Tarif proposé par le participant (multiple de 10 DA, dans les bornes de la catégorie). Revalidé par le serveur. */
      negotiatedPrice: z.number().int().nonnegative().max(10_000_000).optional(),
    }),
  },
  async ({ auth, params, body, req }) => {
    const ev = await loadEventOr404(params.id)
    if (ev.status !== 'APPROVED') throw unprocessable('Les inscriptions ne sont pas ouvertes pour cette manifestation.')
    if (ev.registrationDeadline && new Date() > endOfDay(ev.registrationDeadline)) throw unprocessable('La date limite d’inscription est dépassée.')
    if (new Date() > endOfDay(ev.endDate)) throw unprocessable('Cette manifestation est terminée.')
    const profile = auth ? await prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } }) : null
    const firstName = body.firstName ?? profile?.firstName
    const lastName = body.lastName ?? profile?.lastName
    const email = (profile?.email ?? body.email)?.toLowerCase()
    if (!firstName || !lastName || !email) throw badRequest('Nom, prénom et e-mail sont obligatoires.')
    const category = categoryFromUi[body.category]
    const fee = await prisma.eventFee.findUnique({ where: { eventId_category: { eventId: ev.id, category } } })
    if (!fee) throw badRequest('Catégorie non proposée pour cette manifestation.')
    const price = resolvePrice(fee, body.negotiatedPrice)
    const amount = price.amount
    const accessToken = randomToken(24)

    const existing = await prisma.registration.findUnique({ where: { eventId_email: { eventId: ev.id, email } }, include: { payment: true } })
    let registrationId: string
    let reused = false
    if (existing && existing.status !== 'CANCELLED') {
      if (existing.status === 'CONFIRMED') throw conflict('Vous êtes déjà inscrit(e) à cette manifestation.', { reference: existing.reference })
      // Inscription déjà en attente de paiement : on la réutilise (aucun doublon) et on renouvelle le lien d'accès.
      await prisma.registration.update({
        where: { id: existing.id },
        data: { accessTokenHash: sha256(accessToken), category, ...price, institution: body.institution, phone: body.phone ?? existing.phone, userId: existing.userId ?? auth?.user.id },
      })
      registrationId = existing.id
      reused = true
    } else if (existing) {
      if (existing.payment) throw conflict('Inscription annulée après paiement : contactez l’organisateur.')
      await prisma.registration.update({
        where: { id: existing.id },
        data: { status: amount > 0 ? 'PENDING_PAYMENT' : 'CONFIRMED', cancelledAt: null, category, ...price, accessTokenHash: sha256(accessToken), firstName, lastName, institution: body.institution, userId: auth?.user.id ?? existing.userId },
      })
      registrationId = existing.id
    } else {
      const year = new Date().getFullYear()
      const created = await prisma.registration.create({
        data: {
          reference: `INS-${year}-${randomCode(6)}`,
          eventId: ev.id,
          userId: auth?.user.id,
          firstName,
          lastName,
          email,
          phone: body.phone,
          institution: body.institution,
          category,
          ...price,
          status: amount > 0 ? 'PENDING_PAYMENT' : 'CONFIRMED',
          confirmedAt: amount > 0 ? null : new Date(),
          badgeNumber: `${ev.slug.split('-')[0].toUpperCase().slice(0, 6)}-${randomCode(6)}`,
          qrToken: randomToken(18),
          accessTokenHash: sha256(accessToken),
        },
      })
      registrationId = created.id
    }
    const reg = await prisma.registration.findUniqueOrThrow({ where: { id: registrationId } })
    if (reg.status === 'CONFIRMED') await ensureDocuments(reg.id, ev.id, ['BADGE'])
    await audit({ actorId: auth?.user.id, action: reused ? 'registration.resume' : 'registration.create', entity: 'registration', entityId: reg.id, ip: req.ip })
    const guestLink = `/manifestations/${ev.slug}/inscription?ref=${reg.reference}&token=${accessToken}`
    await notify({
      userId: reg.userId,
      email: reg.email,
      type: 'registration.created',
      title: `Inscription enregistrée — ${ev.title}`,
      body:
        `Bonjour ${reg.firstName}, votre inscription (${categoryLabel[reg.category]}, réf. ${reg.reference}) est enregistrée.` +
        (amount > 0 ? ` Montant à régler : ${amount} DA. Vous pouvez payer et suivre votre inscription via le lien ci-dessous.` : ' Elle est confirmée (inscription gratuite).'),
      href: reg.userId ? '/espace/inscriptions' : guestLink,
    })
    const out = await loadRegistration(reg.id)
    return { ...serializeRegistration(out, { includeQr: true }), accessToken, accessLink: guestLink, resumed: reused }
  },
)

route(
  registrationsRouter,
  '/registrations',
  { method: 'get', path: '/mine', tags: ['M4 · Inscriptions'], summary: 'Mes inscriptions (compte connecté)', auth: true },
  async ({ auth }) => {
    const rows = await prisma.registration.findMany({
      where: { OR: [{ userId: auth.user.id }, ...(auth.user.email ? [{ userId: null, email: { equals: auth.user.email, mode: 'insensitive' as const } }] : [])] },
      include: registrationInclude,
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => serializeRegistration(r, { includeQr: true }))
  },
)

route(
  registrationsRouter,
  '/registrations',
  { method: 'get', path: '/:ref', tags: ['M4 · Inscriptions'], summary: 'Suivi d’une inscription (propriétaire, jeton d’accès ou personnel habilité)', auth: false },
  async ({ req, auth, params }) => respond(req, auth, params.ref),
)

route(
  registrationsRouter,
  '/registrations',
  { method: 'post', path: '/:ref/cancel', tags: ['M4 · Inscriptions'], summary: 'Annuler une inscription non réglée', auth: false },
  async ({ req, auth, params }) => {
    const r = await loadRegistration(params.ref)
    if ((await accessTo(req, auth, r)) !== 'owner') throw forbidden()
    if (r.payment) throw conflict('Inscription déjà réglée : contactez l’organisateur pour une annulation.')
    if (r.status === 'CANCELLED') throw conflict('Inscription déjà annulée.')
    await prisma.registration.update({ where: { id: r.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } })
    await audit({ actorId: auth?.user.id, action: 'registration.cancel', entity: 'registration', entityId: r.id })
    return respond(req, auth, r.id)
  },
)

// ─────────── Paiement simulé ───────────

route(
  registrationsRouter,
  '/payments',
  { method: 'get', path: '/test-cards', tags: ['M4 · Paiement simulé'], summary: 'Cartes de test de la passerelle simulée', auth: false },
  async () => ({ simulated: true, cards: TEST_CARDS, providers: Object.entries(providerLabel).map(([value, label]) => ({ value, label })) }),
)

route(
  registrationsRouter,
  '/registrations',
  {
    method: 'post',
    path: '/:ref/payments',
    tags: ['M4 · Paiement simulé'],
    summary: 'Payer (passerelle simulée). Idempotent : clé d’idempotence obligatoire, un seul paiement validé par inscription.',
    auth: false,
    pre: [publicLimiter],
    body: z.object({
      provider: z.enum(['CIB', 'EDAHABIA', 'SATIM']),
      idempotencyKey: z.string().min(8).max(100),
      cardNumber: z.string().regex(/^[\d ]{12,23}$/).optional(),
      cardHolder: z.string().max(100).optional(), // ignoré : jamais stocké
      simulate: z.enum(['success', 'failure', 'pending']).optional(),
    }),
  },
  async ({ req, auth, params, body }) => {
    const r = await loadRegistration(params.ref)
    if ((await accessTo(req, auth, r)) !== 'owner') throw forbidden()
    const { transaction, replayed } = await pay({
      registrationId: r.id,
      provider: body.provider,
      idempotencyKey: body.idempotencyKey,
      cardNumber: body.cardNumber,
      simulate: body.simulate,
      actorId: auth?.user.id,
      ip: req.ip,
    })
    const reg = await respond(req, auth, r.id)
    return {
      replayed,
      transaction: {
        reference: transaction.reference,
        status: transaction.status.toLowerCase(),
        failureReason: transaction.failureReason ?? undefined,
        amount: Number(transaction.amount),
        method: providerLabel[transaction.provider],
      },
      registration: reg,
    }
  },
)

route(
  registrationsRouter,
  '/payments',
  {
    method: 'post',
    path: '/webhook',
    tags: ['M4 · Paiement simulé'],
    summary: 'Notification serveur-à-serveur de la passerelle simulée (signature HMAC, rejouable sans effet de bord)',
    auth: false,
    body: z.object({ transactionRef: z.string(), status: z.enum(['SUCCEEDED', 'FAILED', 'TIMEOUT']), reason: z.string().max(300).optional() }),
  },
  async ({ req, body }) => {
    const sig = req.get('x-gateway-signature')
    if (!sig || sig !== webhookSignature(JSON.stringify(body))) throw forbidden('Signature de la passerelle invalide.')
    const out = await settle(body.transactionRef, body.status, body.reason)
    return { ok: true, replay: !out.changed, status: out.transaction.status }
  },
)

route(
  registrationsRouter,
  '/payments',
  { method: 'get', path: '/mine', tags: ['M4 · Paiement simulé'], summary: 'Historique de mes transactions', auth: true },
  async ({ auth }) => {
    const rows = await prisma.paymentTransaction.findMany({
      where: { registration: { OR: [{ userId: auth.user.id }, ...(auth.user.email ? [{ userId: null, email: { equals: auth.user.email, mode: 'insensitive' as const } }] : [])] } },
      include: { registration: { include: { event: { select: { id: true, title: true } } } } },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((t) => ({
      reference: t.reference,
      registrationId: t.registrationId,
      registrationRef: t.registration.reference,
      eventId: t.registration.event.id,
      eventTitle: t.registration.event.title,
      provider: t.provider,
      method: providerLabel[t.provider],
      amount: Number(t.amount),
      status: t.status.toLowerCase(),
      failureReason: t.failureReason ?? undefined,
      cardLast4: t.cardLast4 ?? undefined,
      createdAt: t.createdAt.toISOString(),
      completedAt: t.completedAt?.toISOString(),
    }))
  },
)

// ─────────── Documents PDF (reçu, badge, attestation) ───────────

async function docData(r: RegistrationWithAll) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: r.eventId }, include: { laboratory: true } })
  return { ev, dates: fmtRange(ev.startDate, ev.endDate), participant: `${r.firstName} ${r.lastName}` }
}

route(
  registrationsRouter,
  '/registrations',
  { method: 'get', path: '/:ref/receipt', tags: ['M4 · Inscriptions'], summary: 'Reçu de paiement (PDF)', auth: false, produces: 'pdf' },
  async ({ req, auth, params, res }) => {
    const r = await loadRegistration(params.ref)
    if (!(await accessTo(req, auth, r))) throw forbidden()
    if (!r.payment) throw conflict('Aucun paiement validé pour cette inscription.')
    await ensureDocuments(r.id, r.eventId, ['RECEIPT'])
    const doc = await prisma.generatedDocument.findUniqueOrThrow({ where: { kind_registrationId: { kind: 'RECEIPT', registrationId: r.id } } })
    const { ev, dates, participant } = await docData(r)
    const pdf = await receiptPdf({
      participant,
      email: r.email,
      event: ev.title,
      eventDates: dates,
      category: categoryLabel[r.category],
      registrationRef: r.reference,
      transactionRef: r.payment.transaction.reference,
      method: providerLabel[r.payment.provider],
      amount: Number(r.payment.amount),
      price: priceLine(Number(r.negotiatedPrice), Number(r.priceDelta)).replace(/^Tarif : /, ''),
      paidAt: r.payment.paidAt,
      code: doc.verificationCode,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`recu-${r.reference}.pdf`))
    res.send(pdf)
  },
)

route(
  registrationsRouter,
  '/registrations',
  { method: 'get', path: '/:ref/badge', tags: ['M5 · Badges'], summary: 'Badge nominatif avec QR code (PDF) — inscription confirmée', auth: false, produces: 'pdf' },
  async ({ req, auth, params, res }) => {
    const r = await loadRegistration(params.ref)
    if (!(await accessTo(req, auth, r))) throw forbidden()
    if (r.status !== 'CONFIRMED') throw conflict('Le badge est disponible après confirmation (paiement) de l’inscription.')
    await ensureDocuments(r.id, r.eventId, ['BADGE'])
    const { ev, dates, participant } = await docData(r)
    const pdf = await badgePdf({
      participant,
      institution: r.institution,
      event: ev.title,
      eventDates: dates,
      location: ev.location,
      category: categoryLabel[r.category],
      badgeNumber: r.badgeNumber,
      qrToken: r.qrToken,
      priceLine: priceLine(Number(r.negotiatedPrice), Number(r.priceDelta)),
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`badge-${r.badgeNumber}.pdf`))
    res.send(pdf)
  },
)

route(
  registrationsRouter,
  '/registrations',
  { method: 'get', path: '/:ref/certificate', tags: ['M5 · Attestations'], summary: 'Attestation de participation (PDF) — uniquement si présence enregistrée et attestation délivrée', auth: false, produces: 'pdf' },
  async ({ req, auth, params, res }) => {
    const r = await loadRegistration(params.ref)
    if (!(await accessTo(req, auth, r))) throw forbidden()
    const { ev, dates, participant } = await docData(r)
    // Aucune attestation (ni PDF) avant la fin de la manifestation, dans son fuseau horaire.
    if (!eventHasEnded(ev)) throw new HttpError(403, 'CERTIFICATE_NOT_YET_AVAILABLE', CERTIFICATE_NOT_YET)
    if (r.status !== 'CONFIRMED' || r.attendances.length === 0) {
      throw new HttpError(403, 'NOT_PRESENT', 'Attestation réservée aux participants dont la présence a été enregistrée.')
    }
    // Délivrée automatiquement à la fin de la manifestation (une seule attestation par inscription).
    await ensureDocuments(r.id, r.eventId, ['CERTIFICATE'])
    const doc = await prisma.generatedDocument.findUniqueOrThrow({ where: { kind_registrationId: { kind: 'CERTIFICATE', registrationId: r.id } } })
    if (doc.revokedAt) throw new HttpError(403, 'CERTIFICATE_REVOKED', 'Cette attestation a été révoquée.')
    const pdf = await certificatePdf({
      participant,
      institution: r.institution,
      event: ev.title,
      eventType: eventTypeLabel[ev.type],
      eventDates: dates,
      location: ev.location,
      category: categoryLabel[r.category],
      days: r.attendances.length,
      code: doc.verificationCode,
      issuedAt: doc.issuedAt,
      organizer: ev.laboratory ? `${ev.laboratory.name} (${ev.laboratory.acronym})` : (ev.laboratoryOther ?? undefined),
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`attestation-${doc.verificationCode}.pdf`))
    res.send(pdf)
  },
)

// ─────────── Gestion (organisateur, ATS) ───────────

const listQuery = paginationQuery.extend({
  category: z.enum(['communicant', 'auditeur', 'etudiant', 'personnel']).optional(),
  status: z.enum(['paiement_attente', 'payee', 'confirmee', 'annulee', 'present', 'absent']).optional(),
})

function listWhere(eventId: string, q: z.infer<typeof listQuery>): Prisma.RegistrationWhereInput {
  const where: Prisma.RegistrationWhereInput = { eventId }
  if (q.category) where.category = categoryFromUi[q.category]
  if (q.status === 'paiement_attente') where.status = 'PENDING_PAYMENT'
  if (q.status === 'payee') Object.assign(where, { status: 'CONFIRMED', payment: { isNot: null } })
  if (q.status === 'confirmee') where.status = 'CONFIRMED'
  if (q.status === 'annulee') where.status = 'CANCELLED'
  if (q.status === 'present') where.attendances = { some: {} }
  if (q.status === 'absent') Object.assign(where, { status: 'CONFIRMED', attendances: { none: {} } })
  if (q.q)
    where.OR = [
      { lastName: { contains: q.q, mode: 'insensitive' } },
      { firstName: { contains: q.q, mode: 'insensitive' } },
      { email: { contains: q.q, mode: 'insensitive' } },
      { reference: { contains: q.q, mode: 'insensitive' } },
      { badgeNumber: { contains: q.q, mode: 'insensitive' } },
      { institution: { contains: q.q, mode: 'insensitive' } },
    ]
  return where
}

async function assertStaff(auth: AuthContext, eventId: string) {
  const ev = await loadEventOr404(eventId)
  // Consultation : Rectorat et service des manifestations (lecture seule, sans pointage).
  if (!canManageAttendance(auth, ev) && !hasRole(auth, 'RECTORATE') && !isEventsOffice(auth)) throw forbidden()
  return ev
}

route(
  registrationsRouter,
  '/events',
  { method: 'get', path: '/:id/registrations', tags: ['M5 · Présence'], summary: 'Participants inscrits (recherche, filtres, pagination)', auth: true, query: listQuery },
  async ({ auth, params, query }) => {
    const ev = await assertStaff(auth, params.id)
    const where = listWhere(ev.id, query)
    const [rows, total, stats] = await Promise.all([
      prisma.registration.findMany({ where, include: registrationInclude, orderBy: [{ lastName: 'asc' }], ...paginate(query.page, query.pageSize) }),
      prisma.registration.count({ where }),
      registrationStats(ev.id),
    ])
    return { ...paged(rows.map((r) => serializeRegistration(r, { includeQr: false })), total, query.page, query.pageSize), stats }
  },
)

route(
  registrationsRouter,
  '/registrations',
  { method: 'get', path: '/', tags: ['M5 · Présence'], summary: 'Toutes les inscriptions des manifestations que je gère (organisateur / ATS)', auth: true, query: listQuery.extend({ eventId: z.string().optional() }) },
  async ({ auth, query }) => {
    const events = await prisma.event.findMany({ where: { status: 'APPROVED', ...(query.eventId ? { id: query.eventId } : {}) } })
    const allowed = events.filter((e) => canManageAttendance(auth, e) || hasRole(auth, 'RECTORATE') || isEventsOffice(auth)).map((e) => e.id)
    const where: Prisma.RegistrationWhereInput = { AND: [{ eventId: { in: allowed } }, { ...listWhere('', query), eventId: undefined }] }
    const [rows, total] = await Promise.all([
      prisma.registration.findMany({ where, include: registrationInclude, orderBy: [{ createdAt: 'desc' }], ...paginate(query.page, query.pageSize) }),
      prisma.registration.count({ where }),
    ])
    return paged(rows.map((r) => serializeRegistration(r, { includeQr: false })), total, query.page, query.pageSize)
  },
)

export async function registrationStats(eventId: string) {
  const [byStatus, paid, present, byCat] = await Promise.all([
    prisma.registration.groupBy({ by: ['status'], where: { eventId }, _count: { _all: true } }),
    prisma.payment.aggregate({ where: { registration: { eventId } }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.registration.count({ where: { eventId, attendances: { some: {} } } }),
    prisma.registration.groupBy({ by: ['category'], where: { eventId, status: { not: 'CANCELLED' } }, _count: { _all: true } }),
  ])
  const count = (s: string) => byStatus.find((b) => b.status === s)?._count._all ?? 0
  return {
    total: count('PENDING_PAYMENT') + count('CONFIRMED'),
    pendingPayment: count('PENDING_PAYMENT'),
    confirmed: count('CONFIRMED'),
    cancelled: count('CANCELLED'),
    paid: paid._count._all,
    revenue: Number(paid._sum.amount ?? 0),
    present,
    byCategory: Object.fromEntries(byCat.map((c) => [categoryUi[c.category], c._count._all])),
  }
}

route(
  registrationsRouter,
  '/events',
  { method: 'get', path: '/:id/registrations.csv', tags: ['M5 · Présence'], summary: 'Export CSV des participants', auth: true, produces: 'csv', query: listQuery },
  async ({ auth, params, query, res }) => {
    const ev = await assertStaff(auth, params.id)
    const rows = await prisma.registration.findMany({ where: listWhere(ev.id, { ...query, page: 1, pageSize: 200 }), include: registrationInclude, orderBy: { lastName: 'asc' } })
    const esc = (v: unknown) => {
      const s = String(v ?? '')
      // Neutralise l'injection de formules dans les tableurs
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
      return `"${safe.replace(/"/g, '""')}"`
    }
    const header = ['Référence', 'Matricule', 'Nom', 'Prénom', 'E-mail', 'Établissement', 'Catégorie', 'Montant (DA)', 'Statut', 'Transaction', 'N° badge', 'Présent', 'Première présence']
    const lines = rows.map((r) => {
      const s = serializeRegistration(r, { includeQr: false })
      return [r.reference, r.user?.matricule ?? '', r.lastName, r.firstName, r.email, r.institution, categoryLabel[r.category], Number(r.amount), s.status, s.payment?.reference ?? '', r.badgeNumber, s.attended ? 'oui' : 'non', s.attendedAt ?? ''].map(esc).join(';')
    })
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', contentDisposition(`participants-${ev.slug}.csv`))
    res.send('﻿' + [header.map(esc).join(';'), ...lines].join('\r\n'))
  },
)

// ─────────── Liste des inscrits : pointage manuel ───────────

route(
  registrationsRouter,
  '/events',
  {
    method: 'put',
    path: '/:id/registrations/:regId/attendance',
    tags: ['M5 · Présence'],
    summary: 'Marquer (ou retirer) la présence d’un participant depuis la liste des inscrits',
    auth: true,
    body: z.object({ present: z.boolean() }),
  },
  async ({ auth, params, body }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageAttendance(auth, ev)) throw forbidden()
    if (ev.status !== 'APPROVED') throw unprocessable('La présence ne se gère que pour une manifestation validée.')
    const reg = await prisma.registration.findFirst({ where: { id: params.regId, eventId: ev.id }, include: { attendances: true, documents: true } })
    if (!reg) throw notFound('Inscription introuvable.')
    if (body.present) {
      if (reg.status !== 'CONFIRMED') throw unprocessable('Seule une inscription confirmée peut être marquée présente.')
      if (!reg.attendances.length) {
        // Jour de pointage : aujourd'hui, ramené dans les dates de la manifestation.
        const today = new Date(`${localToday(ev.timezone)}T00:00:00Z`)
        const d = today < ev.startDate ? ev.startDate : today > ev.endDate ? ev.endDate : today
        await prisma.attendance.create({ data: { registrationId: reg.id, day: d, checkedById: auth.user.id, method: 'MANUAL' } })
        await audit({ actorId: auth.user.id, action: 'attendance.manual', entity: 'registration', entityId: reg.id, metadata: { present: true } })
      }
    } else if (reg.attendances.length) {
      if (reg.documents.some((d) => d.kind === 'CERTIFICATE' && !d.revokedAt))
        throw conflict('Une attestation a déjà été délivrée à ce participant : sa présence ne peut plus être retirée.')
      await prisma.attendance.deleteMany({ where: { registrationId: reg.id } })
      await audit({ actorId: auth.user.id, action: 'attendance.manual', entity: 'registration', entityId: reg.id, metadata: { present: false } })
    }
    const out = await prisma.registration.findUniqueOrThrow({ where: { id: reg.id }, include: registrationInclude })
    return serializeRegistration(out, { includeQr: false })
  },
)

// ─────────── Délivrance des attestations ───────────

export async function issueCertificates(eventId: string, actorId: string | null) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } })
  if (!eventHasEnded(ev)) throw new HttpError(403, 'CERTIFICATE_NOT_YET_AVAILABLE', CERTIFICATE_NOT_YET)
  const present = await prisma.registration.findMany({
    where: { eventId, status: 'CONFIRMED', attendances: { some: {} }, documents: { none: { kind: 'CERTIFICATE' } } },
  })
  for (const r of present) {
    await ensureDocuments(r.id, eventId, ['CERTIFICATE'])
    await notify({
      userId: r.userId,
      email: r.email,
      type: 'certificate.available',
      title: `Votre attestation de participation — ${ev.title}`,
      body: `Bonjour ${r.firstName}, votre attestation de participation est disponible au téléchargement. Elle est vérifiable publiquement grâce à son QR code.`,
      href: r.userId ? '/espace/attestations' : `/manifestations/${ev.slug}/inscription?ref=${r.reference}`,
    })
  }
  if (present.length) await audit({ actorId, action: 'certificates.issue', entity: 'event', entityId: eventId, metadata: { count: present.length } })
  return { issued: present.length }
}

route(
  registrationsRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/certificates/issue',
    tags: ['M5 · Attestations'],
    summary: 'Délivrer les attestations aux participants PRÉSENTS (automatique le lendemain de la clôture)',
    auth: true,
  },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageEvent(auth, ev)) throw forbidden()
    return issueCertificates(ev.id, auth.user.id)
  },
)

export { fullName }
