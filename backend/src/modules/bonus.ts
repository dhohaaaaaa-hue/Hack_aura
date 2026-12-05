/**
 * Modules bonus :
 *  M6 — Hébergement universitaire (quotas, réservations, prévention du surbooking).
 *  M7 — Actes et archives (actes PDF avec table des matières, métadonnées bibliographiques, DOI,
 *       dépôts BIB et ASJP/CERIST SIMULÉS, rapport final scientifique et financier).
 * Les intégrations externes sont des SIMULATIONS explicites : aucun système réel n'est contacté.
 */
import { Router, type Request } from 'express'
import { z } from 'zod'
import { fullName, hasRole, sha256, type AuthContext } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { randomCode, verificationCode } from '../common/codes.js'
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../common/errors.js'
import { route } from '../common/http.js'
import { notify } from '../common/notify.js'
import { finalReportPdf, fmtRange, proceedingsPdf } from '../common/pdf.js'
import { canManageEvent, loadEventOr404 } from '../common/permissions.js'
import { prisma } from '../common/prisma.js'
import { categoryLabel, day } from '../common/serializers.js'
import { contentDisposition, readFile, saveFile } from '../common/storage.js'

export const bonusRouter = Router()

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const asDate = (s: string) => new Date(`${s}T00:00:00Z`)

// ═══════════════════════════ M6 — Hébergement ═══════════════════════════

async function bookedRooms(accommodationId: string, db: typeof prisma | Parameters<Parameters<typeof prisma.$transaction>[0]>[0] = prisma) {
  const agg = await db.accommodationReservation.aggregate({ where: { accommodationId, status: { in: ['REQUESTED', 'CONFIRMED'] } }, _sum: { rooms: true } })
  return agg._sum.rooms ?? 0
}

async function serializeAccommodation(a: { id: string; name: string; address: string; kind: string; totalRooms: number; pricePerNight: unknown; checkInFrom: Date; checkOutUntil: Date; eventId: string }) {
  const booked = await bookedRooms(a.id)
  return {
    id: a.id,
    eventId: a.eventId,
    name: a.name,
    address: a.address,
    kind: a.kind,
    totalRooms: a.totalRooms,
    bookedRooms: booked,
    availableRooms: Math.max(0, a.totalRooms - booked),
    pricePerNight: Number(a.pricePerNight),
    checkInFrom: day(a.checkInFrom),
    checkOutUntil: day(a.checkOutUntil),
  }
}

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/accommodations', tags: ['M6 · Hébergement'], summary: 'Hébergements proposés et chambres disponibles', auth: false },
  async ({ params }) => {
    const ev = await loadEventOr404(params.id)
    if (ev.status !== 'APPROVED') throw notFound()
    const rows = await prisma.accommodation.findMany({ where: { eventId: ev.id }, orderBy: { name: 'asc' } })
    return Promise.all(rows.map(serializeAccommodation))
  },
)

const accommodationBody = z.object({
  name: z.string().trim().min(3).max(150),
  address: z.string().trim().min(3).max(300),
  kind: z.string().trim().min(3).max(80),
  totalRooms: z.coerce.number().int().min(0).max(5000),
  pricePerNight: z.coerce.number().min(0).max(1e6),
  checkInFrom: dateStr,
  checkOutUntil: dateStr,
})

route(
  bonusRouter,
  '/events',
  { method: 'post', path: '/:id/accommodations', tags: ['M6 · Hébergement'], summary: 'Ajouter un hébergement (organisateur)', auth: true, body: accommodationBody, status: 201 },
  async ({ auth, params, body }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageEvent(auth, ev)) throw forbidden()
    const a = await prisma.accommodation.create({ data: { ...body, eventId: ev.id, checkInFrom: asDate(body.checkInFrom), checkOutUntil: asDate(body.checkOutUntil) } })
    return serializeAccommodation(a)
  },
)

route(
  bonusRouter,
  '/accommodations',
  { method: 'put', path: '/:id', tags: ['M6 · Hébergement'], summary: 'Modifier un hébergement (le quota ne peut descendre sous les chambres réservées)', auth: true, body: accommodationBody },
  async ({ auth, params, body }) => {
    const a = await prisma.accommodation.findUnique({ where: { id: params.id }, include: { event: true } })
    if (!a) throw notFound()
    if (!canManageEvent(auth, a.event)) throw forbidden()
    const booked = await bookedRooms(a.id)
    if (body.totalRooms < booked) throw conflict(`Quota impossible : ${booked} chambre(s) déjà réservée(s).`)
    const upd = await prisma.accommodation.update({ where: { id: a.id }, data: { ...body, checkInFrom: asDate(body.checkInFrom), checkOutUntil: asDate(body.checkOutUntil) } })
    return serializeAccommodation(upd)
  },
)

async function registrationForReservation(req: Request, auth: AuthContext | null, ref: string) {
  const r = await prisma.registration.findFirst({ where: { OR: [{ id: ref }, { reference: ref }] } })
  if (!r) throw notFound('Inscription introuvable.')
  const token = req.get('x-registration-token') ?? (typeof req.query.token === 'string' ? req.query.token : undefined)
  const owner = (auth && (r.userId === auth.user.id || (!!auth.user.email && r.email.toLowerCase() === auth.user.email.toLowerCase()))) || (token && sha256(token) === r.accessTokenHash)
  if (!owner) throw forbidden()
  return r
}

route(
  bonusRouter,
  '/accommodations',
  {
    method: 'post',
    path: '/:id/reservations',
    tags: ['M6 · Hébergement'],
    summary: 'Demander une réservation (inscription confirmée requise) — verrou anti-surbooking',
    auth: false,
    status: 201,
    body: z.object({ registrationRef: z.string(), rooms: z.coerce.number().int().min(1).max(3).default(1), checkIn: dateStr, checkOut: dateStr, note: z.string().max(500).optional() }),
  },
  async ({ req, auth, params, body }) => {
    const reg = await registrationForReservation(req, auth, body.registrationRef)
    if (reg.status !== 'CONFIRMED') throw unprocessable('Réservation possible uniquement pour une inscription confirmée.')
    if (body.checkOut <= body.checkIn) throw badRequest('La date de départ doit suivre la date d’arrivée.')
    const res = await prisma.$transaction(async (tx) => {
      // Verrou pessimiste sur l'hébergement : deux demandes simultanées ne peuvent pas dépasser le quota.
      const [acc] = await tx.$queryRaw<Array<{ id: string; totalRooms: number; eventId: string; checkInFrom: Date; checkOutUntil: Date }>>`
        SELECT id, "totalRooms", "eventId", "checkInFrom", "checkOutUntil" FROM "Accommodation" WHERE id = ${params.id} FOR UPDATE`
      if (!acc) throw notFound('Hébergement introuvable.')
      if (acc.eventId !== reg.eventId) throw badRequest('Cet hébergement ne concerne pas votre manifestation.')
      if (asDate(body.checkIn) < acc.checkInFrom || asDate(body.checkOut) > acc.checkOutUntil) throw badRequest('Dates hors de la période proposée.')
      const existing = await tx.accommodationReservation.findUnique({ where: { accommodationId_registrationId: { accommodationId: acc.id, registrationId: reg.id } } })
      if (existing && ['REQUESTED', 'CONFIRMED'].includes(existing.status)) throw conflict('Vous avez déjà une réservation dans cet hébergement.')
      const booked = await bookedRooms(acc.id, tx)
      if (booked + body.rooms > acc.totalRooms) throw conflict(`Complet : ${Math.max(0, acc.totalRooms - booked)} chambre(s) disponible(s).`)
      const data = { rooms: body.rooms, checkIn: asDate(body.checkIn), checkOut: asDate(body.checkOut), note: body.note, status: 'REQUESTED' as const, userId: reg.userId }
      return existing
        ? tx.accommodationReservation.update({ where: { id: existing.id }, data })
        : tx.accommodationReservation.create({ data: { ...data, accommodationId: acc.id, registrationId: reg.id } })
    })
    await audit({ actorId: auth?.user.id, action: 'reservation.request', entity: 'registration', entityId: reg.id, metadata: { reservation: res.id } })
    return res
  },
)

route(
  bonusRouter,
  '/accommodations',
  { method: 'get', path: '/reservations/mine', tags: ['M6 · Hébergement'], summary: 'Mes réservations', auth: true },
  async ({ auth }) => {
    const rows = await prisma.accommodationReservation.findMany({
      where: { registration: { OR: [{ userId: auth.user.id }, ...(auth.user.email ? [{ email: { equals: auth.user.email, mode: 'insensitive' as const } }] : [])] } },
      include: { accommodation: { include: { event: { select: { id: true, title: true } } } }, registration: { select: { reference: true } } },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      rooms: r.rooms,
      checkIn: day(r.checkIn),
      checkOut: day(r.checkOut),
      accommodation: r.accommodation.name,
      address: r.accommodation.address,
      eventId: r.accommodation.event.id,
      eventTitle: r.accommodation.event.title,
      registrationRef: r.registration.reference,
      total: Number(r.accommodation.pricePerNight) * r.rooms * Math.round((r.checkOut.getTime() - r.checkIn.getTime()) / 86400_000),
    }))
  },
)

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/reservations', tags: ['M6 · Hébergement'], summary: 'Réservations reçues (organisateur)', auth: true },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    if (!canManageEvent(auth, ev) && !hasRole(auth, 'ATS_AGENT')) throw forbidden()
    const rows = await prisma.accommodationReservation.findMany({
      where: { accommodation: { eventId: ev.id } },
      include: { accommodation: true, registration: true },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      rooms: r.rooms,
      checkIn: day(r.checkIn),
      checkOut: day(r.checkOut),
      accommodation: r.accommodation.name,
      participant: `${r.registration.firstName} ${r.registration.lastName}`,
      category: categoryLabel[r.registration.category],
      note: r.note,
    }))
  },
)

route(
  bonusRouter,
  '/reservations',
  {
    method: 'post',
    path: '/:id/status',
    tags: ['M6 · Hébergement'],
    summary: 'Confirmer / refuser (organisateur) ou annuler (participant) une réservation',
    auth: false,
    body: z.object({ status: z.enum(['CONFIRMED', 'REJECTED', 'CANCELLED']), registrationRef: z.string().optional() }),
  },
  async ({ req, auth, params, body }) => {
    const r = await prisma.accommodationReservation.findUnique({ where: { id: params.id }, include: { accommodation: { include: { event: true } }, registration: true } })
    if (!r) throw notFound()
    if (body.status === 'CANCELLED') await registrationForReservation(req, auth, r.registration.reference)
    else if (!auth || !canManageEvent(auth, r.accommodation.event)) throw forbidden()
    if (!['REQUESTED', 'CONFIRMED'].includes(r.status)) throw conflict('Réservation déjà clôturée.')
    const upd = await prisma.accommodationReservation.update({ where: { id: r.id }, data: { status: body.status } })
    if (body.status !== 'CANCELLED') {
      await notify({
        userId: r.registration.userId,
        email: r.registration.email,
        type: 'reservation.decision',
        title: `Hébergement ${body.status === 'CONFIRMED' ? 'confirmé' : 'refusé'} — ${r.accommodation.name}`,
        body: `Votre demande (${r.rooms} chambre(s), du ${day(r.checkIn)} au ${day(r.checkOut)}) a été ${body.status === 'CONFIRMED' ? 'confirmée' : 'refusée'}.`,
        href: '/espace/hebergement',
      })
    }
    return upd
  },
)

// ═══════════════════════════ M7 — Actes & archives ═══════════════════════════

async function assertEditor(auth: AuthContext, eventId: string) {
  const ev = await loadEventOr404(eventId)
  const m = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } })
  if (!canManageEvent(auth, ev) && m?.role !== 'PRESIDENT') throw forbidden()
  return ev
}

async function acceptedPapers(eventId: string) {
  return prisma.submission.findMany({
    where: { eventId, status: 'ACCEPTED' },
    include: { authors: { orderBy: { position: 'asc' } }, theme: true, files: { orderBy: { version: 'desc' }, include: { originalFile: true } } },
    orderBy: [{ theme: { position: 'asc' } }, { number: 'asc' }],
  })
}

function bibEntry(ev: { slug: string; title: string; startDate: Date; location: string }, p: Awaited<ReturnType<typeof acceptedPapers>>[number], isbn?: string | null) {
  const key = `${p.authors[0]?.fullName.split(' ').pop() ?? 'anon'}${ev.startDate.getUTCFullYear()}${p.number.replace(/\W/g, '')}`
  const esc = (s: string) => s.replace(/[{}\\]/g, '')
  return [
    `@inproceedings{${key},`,
    `  title     = {${esc(p.title)}},`,
    `  author    = {${p.authors.map((a) => esc(a.fullName)).join(' and ')}},`,
    `  booktitle = {${esc(ev.title)}},`,
    `  year      = {${ev.startDate.getUTCFullYear()}},`,
    `  address   = {${esc(ev.location)}},`,
    `  publisher = {Université Badji Mokhtar – Annaba},`,
    ...(p.pages ? [`  pages     = {${p.pages}},`] : []),
    ...(isbn ? [`  isbn      = {${isbn}},`] : []),
    ...(p.doi ? [`  doi       = {${p.doi}},`] : []),
    `  keywords  = {${p.keywords.map(esc).join(', ')}},`,
    `  abstract  = {${esc(p.abstract)}}`,
    '}',
  ].join('\n')
}

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/proceedings', tags: ['M7 · Actes'], summary: 'Actes : métadonnées bibliographiques des communications acceptées', auth: false },
  async ({ params }) => {
    const ev = await loadEventOr404(params.id)
    if (ev.status !== 'APPROVED') throw notFound()
    const [papers, proc, deposits] = await Promise.all([
      acceptedPapers(ev.id),
      prisma.proceedings.findUnique({ where: { eventId: ev.id } }),
      prisma.archiveDeposit.findMany({ where: { eventId: ev.id } }),
    ])
    return {
      eventId: ev.id,
      eventTitle: ev.title,
      proceedings: proc ? { title: proc.title, isbn: proc.isbn, doiPrefix: proc.doiPrefix, generatedAt: proc.generatedAt.toISOString(), available: !!proc.fileId } : null,
      papers: papers.map((p) => ({
        id: p.id,
        number: p.number,
        title: p.title,
        authors: p.authors.map((a) => ({ name: a.fullName, affiliation: a.affiliation })),
        theme: p.theme.name,
        keywords: p.keywords,
        abstract: p.abstract,
        doi: p.doi,
        pages: p.pages,
        hasFinalVersion: p.files.some((f) => f.isFinal),
      })),
      deposits: deposits.map((d) => ({ target: d.target, status: d.status, externalRef: d.externalRef, createdAt: d.createdAt.toISOString(), simulated: d.simulated })),
    }
  },
)

route(
  bonusRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/dois',
    tags: ['M7 · Actes'],
    summary: 'Attribuer des DOI (SIMULÉS, non enregistrés auprès de Crossref/DataCite) aux communications acceptées',
    auth: true,
    body: z.object({ prefix: z.string().regex(/^10\.\d{4,9}$/, 'Préfixe DOI attendu : 10.xxxx').default('10.99999') }),
  },
  async ({ auth, params, body }) => {
    const ev = await assertEditor(auth, params.id)
    const papers = await acceptedPapers(ev.id)
    let assigned = 0
    for (const p of papers) {
      if (p.doi) continue
      await prisma.submission.update({ where: { id: p.id }, data: { doi: `${body.prefix}/ubma.${ev.slug}.${p.number.toLowerCase()}` } })
      assigned++
    }
    await prisma.proceedings.upsert({ where: { eventId: ev.id }, update: { doiPrefix: body.prefix }, create: { eventId: ev.id, title: `Actes — ${ev.title}`, doiPrefix: body.prefix } })
    return { assigned, simulated: true }
  },
)

route(
  bonusRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/proceedings/generate',
    tags: ['M7 · Actes'],
    summary: 'Générer le PDF des actes (page de titre, table des matières, résumés et manuscrits définitifs)',
    auth: true,
    body: z.object({ isbn: z.string().trim().max(30).optional() }),
  },
  async ({ auth, params, body }) => {
    const ev = await assertEditor(auth, params.id)
    const papers = await acceptedPapers(ev.id)
    if (!papers.length) throw unprocessable('Aucune communication acceptée : actes impossibles à générer.')
    const withFiles = await Promise.all(
      papers.map(async (p) => {
        const f = p.files.find((x) => x.isFinal) ?? p.files[0]
        return {
          number: p.number,
          title: p.title,
          authors: p.authors.map((a) => a.fullName).join(', '),
          affiliations: [...new Set(p.authors.map((a) => a.affiliation))].join(' ; '),
          abstract: p.abstract,
          keywords: p.keywords,
          theme: p.theme.name,
          doi: p.doi,
          manuscript: f ? await readFile(f.originalFile.storageKey).catch(() => undefined) : undefined,
        }
      }),
    )
    const pdf = await proceedingsPdf({ event: ev.title, eventDates: fmtRange(ev.startDate, ev.endDate), location: ev.location, isbn: body.isbn, papers: withFiles })
    const file = await saveFile({ buffer: pdf, originalName: `actes-${ev.slug}.pdf`, mimeType: 'application/pdf', ownerId: auth.user.id, folder: 'proceedings' })
    await prisma.proceedings.upsert({
      where: { eventId: ev.id },
      update: { fileId: file.id, isbn: body.isbn, generatedAt: new Date() },
      create: { eventId: ev.id, title: `Actes — ${ev.title}`, isbn: body.isbn, fileId: file.id },
    })
    await audit({ actorId: auth.user.id, action: 'proceedings.generate', entity: 'event', entityId: ev.id, metadata: { papers: papers.length } })
    return { ok: true, papers: papers.length, size: pdf.length }
  },
)

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/proceedings.pdf', tags: ['M7 · Actes'], summary: 'Télécharger les actes (PDF public)', auth: false, produces: 'pdf' },
  async ({ params, res }) => {
    const ev = await loadEventOr404(params.id)
    const proc = await prisma.proceedings.findUnique({ where: { eventId: ev.id }, include: { file: true } })
    if (ev.status !== 'APPROVED' || !proc?.file) throw notFound('Actes non encore publiés.')
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(proc.file.originalName))
    res.send(await readFile(proc.file.storageKey))
  },
)

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/bibliography.bib', tags: ['M7 · Actes'], summary: 'Export BibTeX des communications acceptées', auth: false },
  async ({ params, res }) => {
    const ev = await loadEventOr404(params.id)
    if (ev.status !== 'APPROVED') throw notFound()
    const proc = await prisma.proceedings.findUnique({ where: { eventId: ev.id } })
    const bib = (await acceptedPapers(ev.id)).map((p) => bibEntry(ev, p, proc?.isbn)).join('\n\n')
    res.setHeader('Content-Type', 'application/x-bibtex; charset=utf-8')
    res.setHeader('Content-Disposition', contentDisposition(`${ev.slug}.bib`))
    res.send(bib)
  },
)

// ─── Dépôts SIMULÉS : BIB (bibliothèque universitaire) et ASJP / CERIST ───

/** API externe simulée : valide le dépôt et renvoie un accusé. AUCUN service réel n'est appelé. */
function simulatedExternalApi(target: 'BIB' | 'ASJP', payload: { records: unknown[] }) {
  if (!payload.records.length) return { status: 'REJECTED' as const, response: { simulated: true, error: 'Aucune notice à déposer.' } }
  const ref = target === 'BIB' ? `BIB-UBMA-${randomCode(8)}` : `ASJP-${new Date().getFullYear()}-${randomCode(6)}`
  return {
    status: 'ACCEPTED' as const,
    response: {
      simulated: true,
      service: target === 'BIB' ? 'Bibliothèque centrale UBMA (simulation)' : 'ASJP — Algerian Scientific Journal Platform / CERIST (simulation)',
      receivedRecords: payload.records.length,
      reference: ref,
      receivedAt: new Date().toISOString(),
      message: 'Dépôt simulé accepté. Aucune donnée n’a été transmise à un système externe réel.',
    },
    ref,
  }
}

route(
  bonusRouter,
  '/events',
  {
    method: 'post',
    path: '/:id/archives/:target',
    tags: ['M7 · Archives (simulées)'],
    summary: 'Déposer les métadonnées et les actes auprès de la BIB ou d’ASJP/CERIST — API SIMULÉE',
    auth: true,
    params: z.object({ id: z.string(), target: z.enum(['bib', 'asjp']) }),
  },
  async ({ auth, params }) => {
    const ev = await assertEditor(auth, params.id)
    const target = params.target.toUpperCase() as 'BIB' | 'ASJP'
    const proc = await prisma.proceedings.findUnique({ where: { eventId: ev.id } })
    if (!proc?.fileId) throw unprocessable('Générez d’abord le PDF des actes.')
    const papers = await acceptedPapers(ev.id)
    const payload = {
      collection: proc.title,
      isbn: proc.isbn,
      event: { title: ev.title, startDate: day(ev.startDate), endDate: day(ev.endDate), location: ev.location },
      records: papers.map((p) => ({
        identifier: p.number,
        title: p.title,
        creators: p.authors.map((a) => ({ name: a.fullName, affiliation: a.affiliation })),
        subject: p.keywords,
        description: p.abstract,
        doi: p.doi,
        language: 'fr',
        type: 'conference-paper',
      })),
    }
    const res = simulatedExternalApi(target, payload)
    const dep = await prisma.archiveDeposit.upsert({
      where: { eventId_target: { eventId: ev.id, target } },
      update: { status: res.status, payload, response: res.response, externalRef: res.ref ?? `REJ-${randomCode(8)}` },
      create: { eventId: ev.id, target, status: res.status, payload, response: res.response, externalRef: res.ref ?? `REJ-${randomCode(8)}`, simulated: true },
    })
    await audit({ actorId: auth.user.id, action: `archive.${target.toLowerCase()}`, entity: 'event', entityId: ev.id, metadata: { ref: dep.externalRef, simulated: true } })
    return { target, status: dep.status, externalRef: dep.externalRef, response: res.response, simulated: true }
  },
)

// ─── W4 — Clôture : suivi horodaté, relance des versions définitives, envoi du rapport final ───

function canSeeFinalReport(auth: AuthContext, ev: Awaited<ReturnType<typeof loadEventOr404>>) {
  return canManageEvent(auth, ev) || hasRole(auth, 'RECTORATE') || auth.scopes.some((s) => s.role === 'DEAN' && s.facultyId === ev.facultyId)
}

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/closure', tags: ['M7 · Actes'], summary: 'W4 — Suivi de la clôture (étapes horodatées)', auth: true },
  async ({ auth, params }) => {
    const ev = await loadEventOr404(params.id)
    const m = await prisma.committeeMember.findUnique({ where: { eventId_userId: { eventId: ev.id, userId: auth.user.id } } })
    if (!canSeeFinalReport(auth, ev) && m?.role !== 'PRESIDENT') throw forbidden()
    const [papers, proc, deposits, sent, reminded] = await Promise.all([
      acceptedPapers(ev.id),
      prisma.proceedings.findUnique({ where: { eventId: ev.id } }),
      prisma.archiveDeposit.findMany({ where: { eventId: ev.id } }),
      prisma.auditLog.findFirst({ where: { entity: 'event', entityId: ev.id, action: 'final_report.send' }, orderBy: { createdAt: 'desc' } }),
      prisma.auditLog.findFirst({ where: { entity: 'event', entityId: ev.id, action: 'final_versions.remind' }, orderBy: { createdAt: 'desc' } }),
    ])
    const finals = papers.map((p) => p.files.find((f) => f.isFinal)).filter((f): f is NonNullable<typeof f> => !!f)
    const lastFinal = finals.reduce<Date | null>((d, f) => (!d || f.createdAt > d ? f.createdAt : d), null)
    const dep = (t: 'BIB' | 'ASJP') => deposits.find((d) => d.target === t && d.status === 'ACCEPTED')
    const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null)
    return {
      finalVersions: { received: finals.length, expected: papers.length, lastAt: iso(lastFinal), lastReminderAt: iso(reminded?.createdAt) },
      steps: [
        { key: 'final', label: 'Versions définitives déposées', done: papers.length > 0 && finals.length === papers.length, at: papers.length > 0 && finals.length === papers.length ? iso(lastFinal) : null },
        { key: 'proceedings', label: 'Livre d’actes généré', done: !!proc?.fileId, at: proc?.fileId ? iso(proc.generatedAt) : null },
        { key: 'bib', label: 'Archivé dans BIB', done: !!dep('BIB'), at: iso(dep('BIB')?.createdAt) },
        { key: 'asjp', label: 'Transmis à ASJP', done: !!dep('ASJP'), at: iso(dep('ASJP')?.createdAt) },
        { key: 'report', label: 'Rapport final envoyé au doyen et au Rectorat', done: !!sent, at: iso(sent?.createdAt) },
      ],
    }
  },
)

route(
  bonusRouter,
  '/events',
  { method: 'post', path: '/:id/final-versions/remind', tags: ['M7 · Actes'], summary: 'W4 — Relancer les auteurs acceptés qui n’ont pas déposé leur version définitive', auth: true },
  async ({ auth, params }) => {
    const ev = await assertEditor(auth, params.id)
    const missing = (await acceptedPapers(ev.id)).filter((p) => !p.files.some((f) => f.isFinal))
    if (!missing.length) throw conflict('Toutes les versions définitives ont été déposées.')
    const subs = await prisma.submission.findMany({ where: { id: { in: missing.map((p) => p.id) } }, select: { id: true, number: true, title: true, submitterId: true } })
    for (const s of subs) {
      await notify({
        userId: s.submitterId,
        eventId: ev.id,
        type: 'submission.final_version_reminder',
        title: `Version définitive attendue — ${s.number}`,
        body: `Votre communication « ${s.title} » a été acceptée à ${ev.title}. Merci de déposer sa version définitive pour le livre d’actes.`,
        href: `/espace/soumissions/${s.id}`,
      })
    }
    await audit({ actorId: auth.user.id, action: 'final_versions.remind', entity: 'event', entityId: ev.id, metadata: { reminded: subs.length } })
    return { reminded: subs.length }
  },
)

route(
  bonusRouter,
  '/events',
  { method: 'post', path: '/:id/final-report/send', tags: ['M7 · Actes'], summary: 'W4 — Envoyer le rapport final au doyen de la faculté et au Rectorat', auth: true },
  async ({ auth, params }) => {
    const ev = await assertEditor(auth, params.id)
    const recipients = await prisma.userRole.findMany({
      where: { OR: [{ role: 'RECTORATE' }, { role: 'DEAN', facultyId: ev.facultyId }] },
      select: { userId: true },
    })
    const ids = [...new Set(recipients.map((r) => r.userId))]
    if (!ids.length) throw unprocessable('Aucun doyen ni Rectorat trouvé pour cette manifestation.')
    let doc = await prisma.generatedDocument.findFirst({ where: { eventId: ev.id, kind: 'FINAL_REPORT' } })
    doc ??= await prisma.generatedDocument.create({ data: { kind: 'FINAL_REPORT', eventId: ev.id, verificationCode: verificationCode('RF') } })
    for (const userId of ids) {
      await notify({
        userId,
        eventId: ev.id,
        type: 'event.final_report',
        title: `Rapport final — ${ev.title}`,
        body: `Le rapport final (bilan participatif, financier et scientifique) de « ${ev.title} » est disponible. Code de vérification : ${doc.verificationCode}.`,
        href: `/espace/archives?event=${ev.id}`,
      })
    }
    await audit({ actorId: auth.user.id, action: 'final_report.send', entity: 'event', entityId: ev.id, metadata: { recipients: ids.length } })
    return { sent: ids.length, sentAt: new Date().toISOString() }
  },
)

route(
  bonusRouter,
  '/events',
  { method: 'get', path: '/:id/final-report', tags: ['M7 · Actes'], summary: 'Rapport final scientifique et financier (PDF, généré automatiquement)', auth: true, produces: 'pdf' },
  async ({ auth, params, res }) => {
    const ev = await loadEventOr404(params.id)
    if (!canSeeFinalReport(auth, ev)) throw forbidden()
    const [subs, regs, themes, organizer] = await Promise.all([
      prisma.submission.findMany({ where: { eventId: ev.id, status: { not: 'WITHDRAWN' } }, include: { authors: true, assignments: { include: { evaluation: true } } } }),
      prisma.registration.findMany({ where: { eventId: ev.id, status: { not: 'CANCELLED' } }, include: { payment: true, attendances: true } }),
      prisma.eventTheme.findMany({ where: { eventId: ev.id }, include: { submissions: { where: { status: { not: 'WITHDRAWN' } } } }, orderBy: { position: 'asc' } }),
      prisma.user.findUniqueOrThrow({ where: { id: ev.organizerId } }),
    ])
    const scores = subs.flatMap((s) => s.assignments.map((a) => a.evaluation?.overallScore).filter((x) => x != null).map(Number))
    const byCat: Record<string, { count: number; paid: number; present: number; amount: number }> = {}
    for (const r of regs) {
      const k = categoryLabel[r.category]
      byCat[k] ??= { count: 0, paid: 0, present: 0, amount: 0 }
      byCat[k].count++
      if (r.payment) {
        byCat[k].paid++
        byCat[k].amount += Number(r.payment.amount)
      }
      if (r.attendances.length) byCat[k].present++
    }
    let doc = await prisma.generatedDocument.findFirst({ where: { eventId: ev.id, kind: 'FINAL_REPORT' } })
    doc ??= await prisma.generatedDocument.create({ data: { kind: 'FINAL_REPORT', eventId: ev.id, verificationCode: verificationCode('RF') } })
    const pdf = await finalReportPdf({
      event: ev.title,
      eventDates: fmtRange(ev.startDate, ev.endDate),
      location: ev.location,
      organizer: fullName(organizer),
      budgetRequested: Number(ev.budgetRequested),
      budgetAllocated: Number(ev.budgetAllocated ?? 0),
      budgetCode: ev.budgetCode ?? '—',
      revenue: Object.values(byCat).reduce((s, c) => s + c.amount, 0),
      registrations: byCat,
      submissions: {
        total: subs.length,
        accepted: subs.filter((s) => s.status === 'ACCEPTED').length,
        minor: subs.filter((s) => s.status === 'MINOR_REVISION' || s.status === 'REVISED').length,
        rejected: subs.filter((s) => s.status === 'REJECTED').length,
        pending: subs.filter((s) => ['SUBMITTED', 'UNDER_REVIEW'].includes(s.status)).length,
        averageScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
      },
      themes: themes.map((t) => ({ name: t.name, submissions: t.submissions.length, accepted: t.submissions.filter((s) => s.status === 'ACCEPTED').length })),
      institutions: new Set(subs.flatMap((s) => s.authors.map((a) => a.institutionId ?? a.affiliation))).size,
      code: doc.verificationCode,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`rapport-final-${ev.slug}.pdf`))
    res.send(pdf)
  },
)
