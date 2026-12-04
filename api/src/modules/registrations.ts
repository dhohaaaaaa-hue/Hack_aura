import crypto from 'node:crypto'
import { Router, type Request } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { config } from '../config.js'
import { prisma, type Db } from '../db.js'
import { randomToken, sha256, type CurrentUser } from '../lib/auth.js'
import { conflict, forbidden, notFound, unauthorized, unprocessable } from '../lib/errors.js'
import { fullName, isEventOver, num, randomCode } from '../lib/format.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { buildPdf, header, qrPng } from '../lib/pdf.js'
import { canSeeRegistrations } from '../lib/rbac.js'
import { contentDisposition } from '../lib/storage.js'
import type { Category, Prisma, Provider } from '../generated/prisma/client.js'
import { registrationIsOpen } from './public.js'

/**
 * M4 — Inscriptions par catégorie et paiement par passerelle simulée (IN-01 à IN-03, IN-06).
 *
 * - Une inscription par adresse e-mail et par événement (contrainte unique) : un nouvel essai de
 *   paiement ne crée jamais de doublon d'inscription.
 * - Chaque essai de paiement est une transaction avec une clé d'idempotence : renvoyer la même
 *   requête renvoie la même transaction.
 * - Le résultat arrive par un webhook signé (HMAC). Un webhook rejoué est sans effet.
 * - Un échec, ou une passerelle qui ne répond pas, laisse l'inscription « en attente de paiement ».
 * - Aucune donnée de carte n'est conservée : seuls les 4 derniers chiffres sont transmis par la passerelle.
 *
 * Un participant sans compte accède à son inscription avec une clé personnelle (en-tête
 * `X-Registration-Key`) reçue à l'inscription et par e-mail ; seule son empreinte est stockée.
 */
export const registrationsRouter = Router()

export const CATEGORY_LABELS: Record<Category, string> = { PRESENTER: 'Présentateur', ATTENDEE: 'Auditeur', STUDENT: 'Étudiant' }
export const PROVIDER_LABELS: Record<Provider, string> = { CIB: 'Carte CIB', EDAHABIA: 'Carte Edahabia (Algérie Poste)', SATIM: 'SATIM (paiement en ligne)' }
const STATUS_LABELS = { PENDING_PAYMENT: 'En attente de paiement', PAID: 'Payée' } as const

const regInclude = {
  event: { select: { id: true, slug: true, title: true, startDate: true, endDate: true, location: true, organizerId: true, laboratoryId: true, facultyId: true, departmentId: true, status: true } },
  transactions: { orderBy: { createdAt: 'desc' } },
  documents: true,
} satisfies Prisma.RegistrationInclude
type FullRegistration = Prisma.RegistrationGetPayload<{ include: typeof regInclude }>

const keyOf = (req: Request) => req.get('x-registration-key') ?? ''

/** Participant (compte ou clé personnelle) ou personnel autorisé. */
function relation(req: Request, user: CurrentUser | null, r: FullRegistration): 'owner' | 'staff' | null {
  const key = keyOf(req)
  if (key && crypto.timingSafeEqual(Buffer.from(sha256(key)), Buffer.from(r.accessTokenHash))) return 'owner'
  if (user && (r.userId === user.id || r.email.toLowerCase() === user.email.toLowerCase())) return 'owner'
  if (user && canSeeRegistrations(user, r.event)) return 'staff'
  return null
}

async function loadRegistration(id: string) {
  const r = await prisma.registration.findFirst({ where: { OR: [{ id }, { reference: id }] }, include: regInclude })
  if (!r) throw notFound('Inscription introuvable.')
  return r
}

export async function accessRegistration(req: Request, user: CurrentUser | null, id: string) {
  const r = await loadRegistration(id)
  const rel = relation(req, user, r)
  if (!rel) throw user ? forbidden() : unauthorized('Utilisez le lien personnel reçu par e-mail ou connectez-vous.')
  return { r, rel }
}

function serialize(r: FullRegistration, rel: 'owner' | 'staff') {
  const receipt = r.documents.find((d) => d.kind === 'RECEIPT')
  return {
    id: r.id,
    reference: r.reference,
    event: { id: r.event.id, slug: r.event.slug, title: r.event.title, startDate: r.event.startDate, endDate: r.event.endDate, location: r.event.location },
    firstName: r.firstName,
    lastName: r.lastName,
    email: r.email,
    institution: r.institution,
    category: r.category,
    categoryLabel: CATEGORY_LABELS[r.category],
    amount: num(r.amount),
    status: r.status,
    statusLabel: STATUS_LABELS[r.status],
    paidAt: r.paidAt,
    createdAt: r.createdAt,
    checkedInAt: r.checkedInAt,
    receipt: receipt ? { verificationCode: receipt.verificationCode, issuedAt: receipt.createdAt } : null,
    badgeAvailable: r.status === 'PAID',
    certificateAvailable: !!r.checkedInAt && isEventOver(r.event),
    eventOver: isEventOver(r.event),
    transactions: r.transactions.map((t) => ({
      reference: t.reference,
      provider: t.provider,
      providerLabel: PROVIDER_LABELS[t.provider],
      amount: num(t.amount),
      status: t.status,
      failureReason: t.failureReason,
      cardLast4: t.cardLast4,
      createdAt: t.createdAt,
      completedAt: t.completedAt,
      ...(rel === 'staff' ? { webhookCount: t.webhookCount } : {}),
    })),
    relation: rel,
  }
}

/** Clé personnelle dérivée du secret serveur : le même lien peut être renvoyé sans être stocké en clair. */
export const accessKeyFor = (reference: string) => crypto.createHmac('sha256', config.secret).update(`registration:${reference}`).digest('base64url')

const accessLink = (r: { id: string }, key: string) => `${config.publicUrl}/inscription/${r.id}?cle=${key}`

// ───────────── Inscription ─────────────

/** Limite les inscriptions anonymes en rafale (pic d'inscriptions légitime : 30 par minute et par adresse IP). */
const registerLimiter = rateLimit({ windowMs: 60_000, limit: config.isTest ? 10_000 : 30, standardHeaders: true, legacyHeaders: false })

const registerBody = z
  .object({
    category: z.enum(['PRESENTER', 'ATTENDEE', 'STUDENT']),
    firstName: z.string().trim().min(2, 'Prénom trop court.').max(80),
    lastName: z.string().trim().min(2, 'Nom trop court.').max(80),
    email: z.email('Adresse e-mail invalide.').max(160),
    institution: z.string().trim().min(2, 'Indiquez votre établissement.').max(160),
    consent: z.literal(true, 'Vous devez accepter le traitement de vos données pour vous inscrire.'),
  })
  .openapi('RegistrationInput')

route(
  registrationsRouter,
  { method: 'post', path: '/public/events/:slug/registrations', tag: 'M4 · Inscriptions', summary: 'Inscription en ligne (sans compte possible) : le tarif dépend de la catégorie', auth: false, body: registerBody, status: 201, pre: [registerLimiter] },
  async ({ params, body, user, res }) => {
    const ev = await prisma.event.findUnique({ where: { slug: params.slug }, include: { fees: true } })
    if (!ev || ev.status !== 'APPROVED') throw notFound('Événement introuvable.')
    if (!registrationIsOpen(ev)) throw unprocessable('Les inscriptions sont closes pour cet événement.')
    const fee = ev.fees.find((f) => f.category === body.category)
    if (!fee) throw unprocessable('Cette catégorie n’est pas proposée pour cet événement.')
    // Connecté : l'inscription est rattachée au compte et à son adresse.
    const email = (user ? user.email : body.email).toLowerCase()
    const existing = await prisma.registration.findUnique({ where: { eventId_email: { eventId: ev.id, email } }, include: regInclude })
    if (existing) {
      if (user) {
        res.locals.status = 200
        return { registration: serialize(existing, 'owner'), existing: true }
      }
      // Sans compte : on renvoie le lien personnel par e-mail, sans rien révéler ici.
      const key = accessKeyFor(existing.reference)
      await notify({ email, subject: `Votre inscription ${existing.reference}`, body: `Une inscription existe déjà pour cette adresse. Lien personnel : ${accessLink(existing, key)}`, link: accessLink(existing, key) })
      throw conflict('Une inscription existe déjà pour cette adresse. Le lien personnel vient d’être renvoyé par e-mail.', 'ALREADY_REGISTERED')
    }
    const reference = `INS-${ev.startDate.getUTCFullYear()}-${randomCode(6)}`
    const key = accessKeyFor(reference)
    const r = await prisma.registration.create({
      data: {
        reference,
        eventId: ev.id,
        userId: user?.id ?? null,
        firstName: user?.firstName ?? body.firstName,
        lastName: user?.lastName ?? body.lastName,
        email,
        institution: body.institution,
        category: body.category,
        amount: fee.amount,
        accessTokenHash: sha256(key),
        qrToken: randomToken(18),
        // Catégorie gratuite : rien à payer, l'inscription est confirmée tout de suite.
        ...(Number(fee.amount) === 0 ? { status: 'PAID' as const, paidAt: new Date(), documents: { create: { kind: 'RECEIPT' as const, eventId: ev.id, verificationCode: randomCode(12) } } } : {}),
      },
      include: regInclude,
    })
    await log({ actorId: user?.id ?? null, action: 'registration.created', entity: 'registration', entityId: r.id, data: { reference: r.reference, category: r.category, amount: num(r.amount) } })
    await notify({
      userId: user?.id,
      email,
      subject: `Inscription ${r.reference} enregistrée — ${ev.title}`,
      body: `Catégorie : ${CATEGORY_LABELS[r.category]}, montant : ${num(r.amount)} DA. Statut : en attente de paiement.`,
      link: user ? `/inscription/${r.id}` : accessLink(r, key),
    })
    return { registration: serialize(r, 'owner'), accessKey: key }
  },
)

route(
  registrationsRouter,
  { method: 'get', path: '/registrations/mine', tag: 'M4 · Inscriptions', summary: 'Mes inscriptions (compte connecté)', auth: true },
  async ({ user }) => {
    const rows = await prisma.registration.findMany({ where: { OR: [{ userId: user.id }, { email: user.email.toLowerCase() }] }, include: regInclude, orderBy: { createdAt: 'desc' } })
    return rows.map((r) => serialize(r, 'owner'))
  },
)

route(
  registrationsRouter,
  { method: 'get', path: '/registrations/:id', tag: 'M4 · Inscriptions', summary: 'Détail d’une inscription (participant par compte ou clé personnelle, ou personnel autorisé)', auth: false },
  async ({ req, user, params }) => {
    const { r, rel } = await accessRegistration(req, user, params.id)
    return serialize(r, rel)
  },
)

// ───────────── Paiement ─────────────

const payBody = z.object({ provider: z.enum(['CIB', 'EDAHABIA', 'SATIM']), idempotencyKey: z.string().min(16).max(80) }).openapi('PaymentInput')

route(
  registrationsRouter,
  {
    method: 'post',
    path: '/registrations/:id/payments',
    tag: 'M4 · Paiement',
    summary: 'Ouvre un essai de paiement sur la passerelle simulée (idempotent)',
    description: 'Même clé d’idempotence → même transaction. Un nouvel essai abandonne l’essai en attente précédent. Refusé si l’inscription est déjà payée.',
    auth: false,
    body: payBody,
    status: 201,
  },
  async ({ req, user, params, body, res }) => {
    const { r, rel } = await accessRegistration(req, user, params.id)
    if (rel !== 'owner') throw forbidden('Seul le participant peut payer son inscription.')
    const same = await prisma.transaction.findUnique({ where: { idempotencyKey: body.idempotencyKey } })
    if (same) {
      if (same.registrationId !== r.id) throw conflict('Clé d’idempotence déjà utilisée.')
      res.locals.status = 200
      return { transaction: { reference: same.reference, status: same.status }, paymentUrl: `/paiement/${same.reference}`, replayed: true }
    }
    if (r.status === 'PAID') throw conflict('Cette inscription est déjà payée.', 'ALREADY_PAID')
    const tx = await prisma.$transaction(async (db) => {
      await db.$queryRaw`SELECT id FROM "Registration" WHERE id = ${r.id} FOR UPDATE`
      await db.transaction.updateMany({ where: { registrationId: r.id, status: 'PENDING' }, data: { status: 'FAILED', failureReason: 'Abandonné : remplacé par un nouvel essai', completedAt: new Date() } })
      return db.transaction.create({
        data: { reference: `TX-${randomCode(10)}`, idempotencyKey: body.idempotencyKey, registrationId: r.id, provider: body.provider, amount: r.amount },
      })
    })
    await log({ actorId: user?.id ?? null, action: 'payment.started', entity: 'registration', entityId: r.id, data: { transaction: tx.reference, provider: tx.provider } })
    return { transaction: { reference: tx.reference, status: tx.status }, paymentUrl: `/paiement/${tx.reference}`, replayed: false }
  },
)

// ───────────── Webhook signé ─────────────

const webhookKey = () => crypto.createHash('sha256').update(`${config.secret}:payment-webhook`).digest()
export const signWebhook = (raw: string) => crypto.createHmac('sha256', webhookKey()).update(raw).digest('hex')

export const webhookPayload = z
  .object({
    transaction: z.string(),
    status: z.enum(['SUCCEEDED', 'FAILED']),
    reason: z.string().max(200).optional(),
    cardLast4: z.string().regex(/^\d{4}$/).optional(),
    occurredAt: z.string(),
  })
  .openapi('PaymentWebhook')

/** Traitement idempotent du retour de la passerelle. */
export async function handleWebhook(raw: string, signature: string) {
  const expected = signWebhook(raw)
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw unauthorized('Signature du webhook invalide.')
  const p = webhookPayload.parse(JSON.parse(raw))
  const outcome = await prisma.$transaction(async (db) => {
    const tx = await db.transaction.findUnique({ where: { reference: p.transaction } })
    if (!tx) throw notFound('Transaction inconnue.')
    await db.$queryRaw`SELECT id FROM "Registration" WHERE id = ${tx.registrationId} FOR UPDATE`
    const fresh = await db.transaction.update({ where: { id: tx.id }, data: { webhookCount: { increment: 1 } } })
    if (fresh.status !== 'PENDING') return { duplicate: true, status: fresh.status, registrationId: tx.registrationId }
    const reg = await db.registration.findUniqueOrThrow({ where: { id: tx.registrationId } })
    const now = new Date()
    if (p.status === 'SUCCEEDED' && reg.status !== 'PAID') {
      await db.transaction.update({ where: { id: tx.id }, data: { status: 'SUCCEEDED', cardLast4: p.cardLast4, completedAt: now } })
      await db.registration.update({ where: { id: reg.id }, data: { status: 'PAID', paidAt: now } })
      await db.document.upsert({
        where: { kind_registrationId: { kind: 'RECEIPT', registrationId: reg.id } },
        create: { kind: 'RECEIPT', eventId: reg.eventId, registrationId: reg.id, verificationCode: randomCode(12) },
        update: {},
      })
      return { duplicate: false, status: 'SUCCEEDED' as const, registrationId: reg.id }
    }
    const reason = p.status === 'SUCCEEDED' ? 'Inscription déjà réglée par une autre transaction' : (p.reason ?? 'Paiement refusé')
    await db.transaction.update({ where: { id: tx.id }, data: { status: 'FAILED', failureReason: reason, cardLast4: p.cardLast4, completedAt: now } })
    return { duplicate: false, status: 'FAILED' as const, registrationId: reg.id, reason }
  })
  if (!outcome.duplicate) {
    const reg = await prisma.registration.findUniqueOrThrow({ where: { id: outcome.registrationId }, include: { event: true } })
    await log({ actorId: null, action: outcome.status === 'SUCCEEDED' ? 'payment.succeeded' : 'payment.failed', entity: 'registration', entityId: reg.id, data: { transaction: p.transaction, reason: 'reason' in outcome ? outcome.reason : undefined } })
    await notify(
      outcome.status === 'SUCCEEDED'
        ? { userId: reg.userId, email: reg.email, subject: `Paiement confirmé — reçu ${reg.reference}`, body: `Votre paiement de ${num(reg.amount)} DA pour « ${reg.event.title} » est confirmé (transaction ${p.transaction}). Votre reçu est disponible dans votre inscription.`, link: `/inscription/${reg.id}` }
        : { userId: reg.userId, email: reg.email, subject: `Paiement non abouti — ${reg.reference}`, body: `Le paiement a échoué (${'reason' in outcome ? outcome.reason : ''}). Votre inscription reste en attente de paiement : vous pouvez réessayer.`, link: `/inscription/${reg.id}` },
    )
  }
  return outcome
}

route(
  registrationsRouter,
  {
    method: 'post',
    path: '/payments/webhook',
    tag: 'M4 · Paiement',
    summary: 'Webhook de la passerelle (signature HMAC dans X-R6-Signature) — idempotent',
    description: 'Un webhook rejoué (même transaction) est accepté mais sans effet : aucun double paiement, aucun doublon de reçu.',
    auth: false,
    body: webhookPayload,
  },
  async ({ req }) => {
    const out = await handleWebhook(JSON.stringify(req.body), req.get('x-r6-signature') ?? '')
    return { received: true, duplicate: out.duplicate, status: out.status }
  },
)

// ───────────── Reçu ─────────────

export const verifyUrl = (code: string) => `${config.publicUrl}/verification/${code}`

export function receiptLines(r: FullRegistration) {
  const tx = r.transactions.find((t) => t.status === 'SUCCEEDED')
  return [
    ['Participant', `${r.firstName} ${r.lastName}`],
    ['Établissement', r.institution],
    ['Événement', r.event.title],
    ['Catégorie', CATEGORY_LABELS[r.category]],
    ['Montant payé', `${new Intl.NumberFormat('fr-FR').format(num(r.amount) ?? 0)} DA`],
    ['Date du paiement', r.paidAt ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' }).format(r.paidAt) : '—'],
    ['Référence de transaction', tx?.reference ?? '—'],
    ['Moyen de paiement', tx ? `${PROVIDER_LABELS[tx.provider]}${tx.cardLast4 ? ` · carte •••• ${tx.cardLast4}` : ''}` : '—'],
    ['Référence d’inscription', r.reference],
  ] as const
}

route(
  registrationsRouter,
  { method: 'get', path: '/registrations/:id/receipt', tag: 'M4 · Paiement', summary: 'Reçu électronique PDF (montant, date, référence de transaction, QR de vérification)', auth: false, produces: 'pdf' },
  async ({ req, user, params, res }) => {
    const { r } = await accessRegistration(req, user, params.id)
    const doc = r.documents.find((d) => d.kind === 'RECEIPT')
    if (r.status !== 'PAID' || !doc) throw conflict('Le reçu est disponible après la confirmation du paiement.')
    const qr = await qrPng(verifyUrl(doc.verificationCode))
    const pdf = await buildPdf((d) => {
      header(d, 'Reçu de paiement', `${r.event.title} — Université Badji Mokhtar – Annaba`)
      d.fontSize(10).fillColor('#4b5b66').text(`Reçu n° ${doc.verificationCode}`)
      d.moveDown(1)
      for (const [k, v] of receiptLines(r)) {
        const y = d.y
        d.font('Helvetica').fontSize(10).fillColor('#4b5b66').text(k, 50, y, { width: 170 })
        d.font('Helvetica-Bold').fillColor('#14212b').text(v, 225, y, { width: 320 })
        d.moveDown(0.6)
      }
      d.moveDown(1)
      d.image(qr, 50, d.y, { width: 110 })
      d.font('Helvetica').fontSize(9).fillColor('#4b5b66').text(`Vérifiez l’authenticité de ce reçu en scannant le QR Code ou sur ${verifyUrl(doc.verificationCode)}`, 175, d.y + 30, { width: 360 })
      d.fontSize(8).text('Paiement réalisé sur une passerelle simulée (environnement de démonstration). Aucune donnée de carte n’est conservée.', 50, 770, { width: 495 })
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`recu-${r.reference}.pdf`))
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(pdf)
  },
)

// ───────────── Liste des inscrits (organisateur, ATS, N1–N3) ─────────────

const listQuery = z.object({
  status: z.enum(['PENDING_PAYMENT', 'PAID']).optional(),
  category: z.enum(['PRESENTER', 'ATTENDEE', 'STUDENT']).optional(),
  q: z.string().max(80).optional(),
  format: z.enum(['json', 'csv']).optional(),
})

async function eventForStaff(user: CurrentUser, id: string) {
  const ev = await prisma.event.findUnique({ where: { id } })
  if (!ev) throw notFound('Événement introuvable.')
  if (!canSeeRegistrations(user, ev)) throw forbidden()
  return ev
}

export async function registrationStats(eventId: string, db: Db = prisma) {
  const rows = await db.registration.findMany({ where: { eventId }, select: { category: true, status: true, amount: true, checkedInAt: true } })
  const byCategory = Object.fromEntries(
    (['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((c) => {
      const xs = rows.filter((r) => r.category === c)
      return [c, { total: xs.length, paid: xs.filter((r) => r.status === 'PAID').length, present: xs.filter((r) => r.checkedInAt).length }]
    }),
  )
  return {
    total: rows.length,
    paid: rows.filter((r) => r.status === 'PAID').length,
    pending: rows.filter((r) => r.status === 'PENDING_PAYMENT').length,
    present: rows.filter((r) => r.checkedInAt).length,
    revenue: rows.filter((r) => r.status === 'PAID').reduce((s, r) => s + (num(r.amount) ?? 0), 0),
    byCategory,
  }
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  // Neutralise les formules (injection CSV) et échappe les guillemets.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

route(
  registrationsRouter,
  { method: 'get', path: '/events/:id/registrations', tag: 'M4 · Inscriptions', summary: 'Liste des inscrits et statistiques (export CSV avec format=csv)', auth: true, query: listQuery },
  async ({ user, params, query, res }) => {
    const ev = await eventForStaff(user, params.id)
    const where: Prisma.RegistrationWhereInput = {
      eventId: ev.id,
      status: query.status,
      category: query.category,
      ...(query.q ? { OR: ['firstName', 'lastName', 'email', 'institution', 'reference'].map((f) => ({ [f]: { contains: query.q, mode: 'insensitive' } })) } : {}),
    }
    const rows = await prisma.registration.findMany({ where, include: { transactions: { where: { status: 'SUCCEEDED' } } }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] })
    if (query.format === 'csv') {
      const head = ['Référence', 'Nom', 'Prénom', 'E-mail', 'Établissement', 'Catégorie', 'Montant (DA)', 'Statut', 'Transaction', 'Payé le', 'Présent']
      const lines = rows.map((r) =>
        [r.reference, r.lastName, r.firstName, r.email, r.institution, CATEGORY_LABELS[r.category], num(r.amount), STATUS_LABELS[r.status], r.transactions[0]?.reference ?? '', r.paidAt?.toISOString() ?? '', r.checkedInAt ? 'oui' : 'non'].map(csvCell).join(';'),
      )
      await log({ actorId: user.id, action: 'registrations.exported', entity: 'event', entityId: ev.id, data: { count: rows.length } })
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', contentDisposition(`inscrits-${ev.slug}.csv`))
      res.setHeader('Cache-Control', 'private, no-store')
      res.send('﻿' + [head.join(';'), ...lines].join('\r\n'))
      return
    }
    return {
      stats: await registrationStats(ev.id),
      items: rows.map((r) => ({
        id: r.id,
        reference: r.reference,
        name: fullName(r),
        email: r.email,
        institution: r.institution,
        category: r.category,
        categoryLabel: CATEGORY_LABELS[r.category],
        amount: num(r.amount),
        status: r.status,
        statusLabel: STATUS_LABELS[r.status],
        transaction: r.transactions[0]?.reference ?? null,
        paidAt: r.paidAt,
        checkedInAt: r.checkedInAt,
      })),
    }
  },
)
