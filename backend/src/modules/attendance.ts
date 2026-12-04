import { Router } from 'express'
import { z } from 'zod'
import { hasRole } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { forbidden } from '../common/errors.js'
import { route } from '../common/http.js'
import { canManageAttendance } from '../common/permissions.js'
import { prisma } from '../common/prisma.js'
import { categoryLabel, day, eventTypeLabel, registrationInclude, serializeRegistration } from '../common/serializers.js'

export const attendanceRouter = Router()

/** Extrait le jeton d'un contenu de QR : « R6B:<jeton> », URL contenant ?badge=, ou jeton brut / n° de badge. */
export function parseBadgeCode(raw: string) {
  const s = raw.trim()
  if (s.startsWith('R6B:')) return { token: s.slice(4) }
  try {
    const u = new URL(s)
    const b = u.searchParams.get('badge')
    if (b) return { token: b }
  } catch {
    /* pas une URL */
  }
  return { token: s, badgeNumber: s.toUpperCase() }
}

type ScanResult = 'OK' | 'ALREADY_CHECKED_IN' | 'UNPAID' | 'CANCELLED' | 'UNKNOWN' | 'WRONG_EVENT'

const messages: Record<ScanResult, string> = {
  OK: 'Présence enregistrée.',
  ALREADY_CHECKED_IN: 'Présence déjà enregistrée aujourd’hui pour ce participant.',
  UNPAID: 'Paiement non finalisé : accès refusé, orientez le participant vers l’accueil.',
  CANCELLED: 'Inscription annulée.',
  UNKNOWN: 'Badge inconnu : aucune inscription ne correspond à ce code.',
  WRONG_EVENT: 'Ce badge correspond à une autre manifestation.',
}

route(
  attendanceRouter,
  '/attendance',
  {
    method: 'post',
    path: '/scan',
    tags: ['M5 · Présence'],
    summary: 'Scanner un badge : identifie, vérifie inscription et paiement, enregistre la présence (sans doublon)',
    auth: true,
    body: z.object({
      code: z.string().trim().min(4).max(300),
      eventId: z.string().optional(),
      dryRun: z.boolean().optional(), // vérification du badge sans pointage
    }),
  },
  async ({ auth, body, req }) => {
    const { token, badgeNumber } = parseBadgeCode(body.code)
    const reg = await prisma.registration.findFirst({
      where: { OR: [{ qrToken: token }, ...(badgeNumber ? [{ badgeNumber }, { reference: badgeNumber }] : [])] },
      include: { ...registrationInclude, event: true },
    })
    const reply = (result: ScanResult, extra: Record<string, unknown> = {}) => ({ ok: result === 'OK', result, message: messages[result], ...extra })
    if (!reg) return reply('UNKNOWN')
    if (!canManageAttendance(auth, reg.event)) throw forbidden('Vous n’êtes pas habilité(e) au contrôle de présence de cette manifestation.')
    const participant = {
      registrationId: reg.id,
      name: `${reg.firstName} ${reg.lastName}`,
      institution: reg.institution,
      category: categoryLabel[reg.category],
      badgeNumber: reg.badgeNumber,
      eventId: reg.eventId,
      eventTitle: reg.event.title,
      paid: !!reg.payment,
      status: serializeRegistration(reg, { includeQr: false }).status,
    }
    if (body.eventId && body.eventId !== reg.eventId) return reply('WRONG_EVENT', { participant })
    if (reg.status === 'CANCELLED') return reply('CANCELLED', { participant })
    if (reg.status !== 'CONFIRMED') return reply('UNPAID', { participant })
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z')
    const outsideDates = today < reg.event.startDate || today > reg.event.endDate
    if (body.dryRun) {
      const done = await prisma.attendance.findUnique({ where: { registrationId_day: { registrationId: reg.id, day: today } } })
      return { ok: true, result: 'VALID', message: done ? 'Badge valide — présence déjà enregistrée aujourd’hui.' : 'Badge valide (aucun pointage effectué).', participant, outsideDates }
    }
    try {
      const a = await prisma.attendance.create({ data: { registrationId: reg.id, day: today, checkedById: auth.user.id, method: 'QR' } })
      await audit({ actorId: auth.user.id, action: 'attendance.check_in', entity: 'registration', entityId: reg.id, metadata: { day: day(today) ?? null }, ip: req.ip })
      return reply('OK', { participant, checkedInAt: a.checkedInAt.toISOString(), outsideDates, warning: outsideDates ? 'Pointage enregistré en dehors des dates officielles de la manifestation.' : undefined })
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        const existing = await prisma.attendance.findUniqueOrThrow({ where: { registrationId_day: { registrationId: reg.id, day: today } } })
        return reply('ALREADY_CHECKED_IN', { participant, checkedInAt: existing.checkedInAt.toISOString() })
      }
      throw err
    }
  },
)

route(
  attendanceRouter,
  '/attendance',
  { method: 'get', path: '/events', tags: ['M5 · Présence'], summary: 'Manifestations pour lesquelles je peux contrôler la présence', auth: true },
  async ({ auth }) => {
    const events = await prisma.event.findMany({ where: { status: 'APPROVED' }, orderBy: { startDate: 'asc' } })
    const mine = events.filter((e) => canManageAttendance(auth, e) || hasRole(auth, 'ADMIN'))
    const stats = await Promise.all(
      mine.map(async (e) => ({
        id: e.id,
        title: e.title,
        type: eventTypeLabel[e.type],
        startDate: day(e.startDate),
        endDate: day(e.endDate),
        confirmed: await prisma.registration.count({ where: { eventId: e.id, status: 'CONFIRMED' } }),
        present: await prisma.registration.count({ where: { eventId: e.id, attendances: { some: {} } } }),
      })),
    )
    return stats
  },
)

route(
  attendanceRouter,
  '/attendance',
  { method: 'get', path: '/recent', tags: ['M5 · Présence'], summary: 'Derniers pointages', auth: true, query: z.object({ eventId: z.string().optional() }) },
  async ({ auth, query }) => {
    const rows = await prisma.attendance.findMany({
      where: query.eventId ? { registration: { eventId: query.eventId } } : {},
      include: { registration: { include: { event: true } } },
      orderBy: { checkedInAt: 'desc' },
      take: 30,
    })
    return rows
      .filter((a) => canManageAttendance(auth, a.registration.event))
      .map((a) => ({
        id: a.id,
        name: `${a.registration.firstName} ${a.registration.lastName}`,
        category: categoryLabel[a.registration.category],
        eventTitle: a.registration.event.title,
        checkedInAt: a.checkedInAt.toISOString(),
      }))
  },
)

// ─────────── Vérification publique des documents ───────────

const kindLabel = {
  RECEIPT: 'Reçu de paiement',
  BADGE: 'Badge de participant',
  CERTIFICATE: 'Attestation de participation',
  EVALUATION_REPORT: 'Rapport d’évaluation',
  PROCEEDINGS: 'Actes',
  FINAL_REPORT: 'Rapport final',
} as const

/** Masque partiellement le nom (« Yacine M. ») : prouve l'authenticité sans exposer de données privées. */
export const maskName = (first: string, last: string) => `${first} ${last.charAt(0).toUpperCase()}.`

route(
  attendanceRouter,
  '/public',
  {
    method: 'get',
    path: '/verify/:code',
    tags: ['M5 · Attestations'],
    summary: 'Vérification publique d’un document (attestation, reçu…) — aucune donnée privée renvoyée',
    auth: false,
  },
  async ({ params }) => {
    const code = params.code.trim().toUpperCase()
    const doc = await prisma.generatedDocument.findUnique({
      where: { verificationCode: code },
      include: { event: true, registration: { include: { attendances: true } }, submission: true },
    })
    if (!doc) return { valid: false, code, message: 'Aucun document ne correspond à ce code.' }
    if (doc.revokedAt) return { valid: false, code, revoked: true, message: 'Ce document a été révoqué.' }
    const ev = doc.event
    return {
      valid: true,
      code: doc.verificationCode,
      kind: doc.kind,
      kindLabel: kindLabel[doc.kind],
      holder: doc.registration ? maskName(doc.registration.firstName, doc.registration.lastName) : undefined,
      category: doc.registration ? categoryLabel[doc.registration.category] : undefined,
      event: ev.title,
      eventType: eventTypeLabel[ev.type],
      eventDates: { start: day(ev.startDate), end: day(ev.endDate) },
      location: ev.location,
      attendanceDays: doc.kind === 'CERTIFICATE' ? doc.registration?.attendances.length : undefined,
      submission: doc.submission ? doc.submission.number : undefined,
      issuedAt: doc.issuedAt.toISOString(),
      issuer: 'Université Badji Mokhtar – Annaba',
    }
  },
)
