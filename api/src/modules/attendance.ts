import { Router, type Response } from 'express'
import { z } from 'zod'
import { config } from '../config.js'
import { prisma } from '../db.js'
import type { CurrentUser } from '../lib/auth.js'
import { conflict, forbidden, notFound, unprocessable } from '../lib/errors.js'
import { fullName, isEventDay, isEventOver, randomCode } from '../lib/format.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { BRAND, buildPdf, qrPng } from '../lib/pdf.js'
import { canManage } from '../lib/rbac.js'
import { contentDisposition } from '../lib/storage.js'
import type { DocumentKind, Event } from '../generated/prisma/client.js'
import { accessRegistration, CATEGORY_LABELS, verifyUrl } from './registrations.js'

/**
 * M5 — Badges nominatifs avec QR Code, contrôle à l'entrée par l'ATS, attestations de présence
 * vérifiables (IN-04, IN-05). Le QR Code du badge contient un jeton opaque propre à l'inscription :
 * le scanner (application ou appareil photo du téléphone) ouvre la page d'accueil de l'ATS.
 */
export const attendanceRouter = Router()

const day = (d: Date) => d.toISOString().slice(0, 10)

export const badgeScanUrl = (qrToken: string) => `${config.publicUrl}/espace/accueil?badge=${encodeURIComponent(qrToken)}`

const canScan = (u: CurrentUser, ev: Pick<Event, 'organizerId' | 'laboratoryId'>) => u.profile === 'A3_ATS' || u.profile === 'ADMIN' || canManage(u, ev)

async function documentFor(kind: DocumentKind, r: { id: string; eventId: string }) {
  return prisma.document.upsert({
    where: { kind_registrationId: { kind, registrationId: r.id } },
    create: { kind, eventId: r.eventId, registrationId: r.id, verificationCode: randomCode(12) },
    update: {},
  })
}

function sendPdf(res: Response, name: string, pdf: Buffer) {
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', contentDisposition(name))
  res.setHeader('Cache-Control', 'private, no-store')
  res.send(pdf)
}

const fmtDay = (d: Date) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(d)
const eventDates = (ev: Pick<Event, 'startDate' | 'endDate'>) => (day(ev.startDate) === day(ev.endDate) ? `le ${fmtDay(ev.startDate)}` : `du ${fmtDay(ev.startDate)} au ${fmtDay(ev.endDate)}`)

// ───────────── Badge (IN-04) ─────────────

route(
  attendanceRouter,
  { method: 'get', path: '/registrations/:id/badge', tag: 'M5 · Badges et attestations', summary: 'Badge nominatif PDF avec QR Code (inscription payée)', auth: false, produces: 'pdf' },
  async ({ req, user, params, res }) => {
    const { r } = await accessRegistration(req, user, params.id)
    if (r.status !== 'PAID') throw conflict('Le badge est disponible après le paiement de l’inscription.')
    const doc = await documentFor('BADGE', r)
    const qr = await qrPng(badgeScanUrl(r.qrToken))
    // Format A6 (105 × 148 mm) : un badge par page, à glisser dans un porte-badge.
    const pdf = await buildPdf(
      (d) => {
        const w = d.page.width
        d.rect(0, 0, w, 74).fill(BRAND)
        d.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text(r.event.title, 16, 14, { width: w - 32, height: 40, ellipsis: true })
        d.font('Helvetica').fontSize(8).text(`${eventDates(r.event)} · ${r.event.location}`, 16, 54, { width: w - 32, height: 12, ellipsis: true })
        d.fillColor('#14212b').font('Helvetica-Bold').fontSize(18).text(`${r.firstName} ${r.lastName}`, 16, 92, { width: w - 32, align: 'center' })
        d.font('Helvetica').fontSize(9).fillColor('#4b5b66').text(r.institution, 16, d.y + 4, { width: w - 32, align: 'center' })
        const y = d.y + 10
        d.roundedRect(w / 2 - 50, y, 100, 20, 10).fill('#c98a1a')
        d.fillColor('#14212b').font('Helvetica-Bold').fontSize(9).text(CATEGORY_LABELS[r.category].toUpperCase(), w / 2 - 50, y + 6, { width: 100, align: 'center' })
        d.image(qr, w / 2 - 60, y + 34, { width: 120 })
        d.font('Helvetica').fontSize(7).fillColor('#4b5b66').text(`Inscription ${r.reference} · vérification ${doc.verificationCode}`, 16, y + 160, { width: w - 32, align: 'center' })
        d.text('Présentez ce QR Code à l’accueil.', 16, d.y + 2, { width: w - 32, align: 'center' })
      },
      { size: 'A6', margin: 16 },
    )
    await log({ actorId: user?.id ?? null, action: 'badge.downloaded', entity: 'registration', entityId: r.id })
    sendPdf(res, `badge-${r.reference}.pdf`, pdf)
  },
)

// ───────────── Contrôle à l'entrée ─────────────

const checkinBody = z
  .object({
    token: z.string().trim().max(400).optional(),
    registrationId: z.string().max(40).optional(),
    eventId: z.string().max(40).optional(),
  })
  .refine((b) => b.token || b.registrationId, 'Scannez un badge ou choisissez un participant.')
  .openapi('CheckinInput')

/** Accepte le jeton seul ou l'URL complète lue dans le QR Code. */
export function tokenFrom(raw: string) {
  try {
    const u = new URL(raw)
    return u.searchParams.get('badge') ?? raw
  } catch {
    return raw
  }
}

route(
  attendanceRouter,
  {
    method: 'post',
    path: '/checkin',
    tag: 'M5 · Badges et attestations',
    summary: 'Scan d’un badge par l’ATS : confirme l’inscription et le paiement, puis enregistre la présence',
    description: 'Résultats : CHECKED_IN (présence enregistrée), ALREADY (déjà pointé), UNPAID (paiement non confirmé, entrée refusée). 422 hors des dates de l’événement, 404 badge inconnu.',
    auth: true,
    body: checkinBody,
  },
  async ({ user, body }) => {
    const token = body.token ? tokenFrom(body.token) : null
    const r = await prisma.registration.findFirst({
      where: token ? { qrToken: token } : { id: body.registrationId },
      include: { event: true, transactions: { where: { status: 'SUCCEEDED' } } },
    })
    if (!r) throw notFound('Badge inconnu : ce QR Code ne correspond à aucune inscription.')
    if (!canScan(user, r.event)) throw forbidden('Le contrôle des badges est réservé à l’ATS et aux organisateurs.')
    if (body.eventId && body.eventId !== r.eventId) throw unprocessable(`Ce badge concerne un autre événement : ${r.event.title}.`)
    if (!isEventDay(r.event)) throw unprocessable(`Le contrôle des badges n’est possible que pendant l’événement (${eventDates(r.event)}).`)
    const participant = { id: r.id, reference: r.reference, name: fullName(r), institution: r.institution, category: CATEGORY_LABELS[r.category], event: r.event.title, paidAt: r.paidAt, transaction: r.transactions[0]?.reference ?? null }
    if (r.status !== 'PAID') {
      await log({ actorId: user.id, action: 'checkin.refused.unpaid', entity: 'registration', entityId: r.id })
      return { result: 'UNPAID', message: 'Paiement non confirmé : entrée refusée. Orientez le participant vers son espace pour régler son inscription.', participant }
    }
    // Mise à jour conditionnelle : deux scans simultanés ne comptent qu'une présence.
    const now = new Date()
    const done = await prisma.registration.updateMany({ where: { id: r.id, checkedInAt: null }, data: { checkedInAt: now, checkedInById: user.id } })
    if (done.count === 0) {
      const fresh = await prisma.registration.findUniqueOrThrow({ where: { id: r.id }, include: { checkedInBy: true } })
      return { result: 'ALREADY', message: 'Participant déjà enregistré.', participant, checkedInAt: fresh.checkedInAt, checkedInBy: fresh.checkedInBy ? fullName(fresh.checkedInBy) : null }
    }
    await log({ actorId: user.id, action: 'checkin.recorded', entity: 'registration', entityId: r.id, data: { reference: r.reference } })
    return { result: 'CHECKED_IN', message: 'Inscription et paiement confirmés. Présence enregistrée.', participant, checkedInAt: now }
  },
)

route(
  attendanceRouter,
  { method: 'get', path: '/checkin/events', tag: 'M5 · Badges et attestations', summary: 'Événements à contrôler (en cours ou à venir) et compteurs de présence', auth: true },
  async ({ user }) => {
    if (!(user.profile === 'A3_ATS' || user.profile === 'ADMIN' || user.profile === 'A2_TEACHER' || user.profile === 'N4_LAB_DIRECTOR')) throw forbidden()
    const since = new Date(Date.now() - 2 * 86400_000)
    const events = await prisma.event.findMany({ where: { status: 'APPROVED', endDate: { gte: since } }, orderBy: { startDate: 'asc' } })
    const mine = events.filter((e) => canScan(user, e))
    const counts = await prisma.registration.groupBy({ by: ['eventId', 'status'], where: { eventId: { in: mine.map((e) => e.id) } }, _count: true })
    const present = await prisma.registration.groupBy({ by: ['eventId'], where: { eventId: { in: mine.map((e) => e.id) }, checkedInAt: { not: null } }, _count: true })
    return mine.map((e) => ({
      id: e.id,
      title: e.title,
      startDate: e.startDate,
      endDate: e.endDate,
      location: e.location,
      today: isEventDay(e),
      paid: counts.find((c) => c.eventId === e.id && c.status === 'PAID')?._count ?? 0,
      pending: counts.find((c) => c.eventId === e.id && c.status === 'PENDING_PAYMENT')?._count ?? 0,
      present: present.find((c) => c.eventId === e.id)?._count ?? 0,
    }))
  },
)

// ───────────── Attestations (IN-05) ─────────────

async function certificatePdf(r: Awaited<ReturnType<typeof accessRegistration>>['r'], code: string) {
  const qr = await qrPng(verifyUrl(code))
  return buildPdf(
    (d) => {
      const w = d.page.width
      const h = d.page.height
      d.rect(18, 18, w - 36, h - 36).lineWidth(3).stroke(BRAND)
      d.rect(26, 26, w - 52, h - 52).lineWidth(0.8).stroke('#c98a1a')
      d.fillColor(BRAND).font('Helvetica-Bold').fontSize(13).text('Université Badji Mokhtar – Annaba', 0, 56, { width: w, align: 'center' })
      d.font('Helvetica-Bold').fontSize(30).text('ATTESTATION DE PARTICIPATION', 0, 100, { width: w, align: 'center' })
      d.fillColor('#14212b').font('Helvetica').fontSize(13).text('Nous attestons que', 0, 160, { width: w, align: 'center' })
      d.font('Helvetica-Bold').fontSize(24).text(`${r.firstName} ${r.lastName}`, 0, 186, { width: w, align: 'center' })
      d.font('Helvetica').fontSize(12).fillColor('#4b5b66').text(r.institution, 0, 220, { width: w, align: 'center' })
      d.fillColor('#14212b').fontSize(13).text(`a participé en qualité de ${CATEGORY_LABELS[r.category].toLowerCase()} à`, 0, 252, { width: w, align: 'center' })
      d.font('Helvetica-Bold').fontSize(15).text(r.event.title, 90, 276, { width: w - 180, align: 'center' })
      d.font('Helvetica').fontSize(12).text(`${eventDates(r.event)}, ${r.event.location}.`, 90, d.y + 6, { width: w - 180, align: 'center' })
      d.image(qr, 60, h - 160, { width: 96 })
      d.fontSize(8).fillColor('#4b5b66').text(`Authenticité vérifiable : ${verifyUrl(code)}\nCode ${code} · inscription ${r.reference}`, 164, h - 120, { width: 300 })
      d.fontSize(11).fillColor('#14212b').text('Le comité d’organisation', w - 260, h - 130, { width: 200, align: 'center' })
    },
    { size: 'A4', layout: 'landscape', margin: 40 },
  )
}

route(
  attendanceRouter,
  { method: 'get', path: '/registrations/:id/certificate', tag: 'M5 · Badges et attestations', summary: 'Attestation de participation PDF avec QR Code (participant pointé présent, après l’événement)', auth: false, produces: 'pdf' },
  async ({ req, user, params, res }) => {
    const { r } = await accessRegistration(req, user, params.id)
    if (!r.checkedInAt) throw conflict('L’attestation est délivrée aux participants dont la présence a été enregistrée à l’entrée.')
    if (!isEventOver(r.event)) throw conflict('L’attestation est délivrée après l’événement.')
    const doc = await documentFor('CERTIFICATE', r)
    await log({ actorId: user?.id ?? null, action: 'certificate.downloaded', entity: 'registration', entityId: r.id })
    sendPdf(res, `attestation-${r.reference}.pdf`, await certificatePdf(r, doc.verificationCode))
  },
)

route(
  attendanceRouter,
  { method: 'post', path: '/events/:id/certificates', tag: 'M5 · Badges et attestations', summary: 'Délivre les attestations de tous les présents et les prévient par e-mail (organisateur, après l’événement)', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id } })
    if (!ev) throw notFound('Événement introuvable.')
    if (!canManage(user, ev)) throw forbidden()
    if (!isEventOver(ev)) throw unprocessable('Les attestations sont délivrées après la fin de l’événement.')
    const present = await prisma.registration.findMany({ where: { eventId: ev.id, checkedInAt: { not: null } }, include: { documents: { where: { kind: 'CERTIFICATE' } } } })
    let issued = 0
    for (const r of present) {
      if (r.documents.length) continue
      await documentFor('CERTIFICATE', r)
      await notify({ userId: r.userId, email: r.email, subject: `Votre attestation de participation — ${ev.title}`, body: 'Votre attestation de participation est disponible dans votre inscription. Elle porte un QR Code de vérification.', link: `/inscription/${r.id}` })
      issued++
    }
    await log({ actorId: user.id, action: 'certificates.issued', entity: 'event', entityId: ev.id, data: { issued, present: present.length } })
    return { issued, alreadyIssued: present.length - issued, present: present.length }
  },
)

