import crypto from 'node:crypto'
import { Router } from 'express'
import { PDFDocument as LibPDF, StandardFonts, rgb } from 'pdf-lib'
import { z } from 'zod'
import { prisma } from '../db.js'
import type { CurrentUser } from '../lib/auth.js'
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../lib/errors.js'
import { fullName, isEventOver, num, randomCode } from '../lib/format.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { buildPdf, header } from '../lib/pdf.js'
import { canManage } from '../lib/rbac.js'
import { contentDisposition, isPdf, readFile, saveFile, signFile } from '../lib/storage.js'
import type { Event } from '../generated/prisma/client.js'
import { accessRegistration, CATEGORY_LABELS } from './registrations.js'
import { TYPE_LABELS } from './events.js'
import { avg, loadSubmission, relationTo, upload } from './submissions.js'

/**
 * Bonus du CDC : M6 hébergement en résidence universitaire (IN-07) et M7 post-événement
 * (PO-01 à PO-04) — versions finales, livre d'actes, archivage BIB et indexation ASJP simulés,
 * rapport final envoyé à N2 et N3.
 */
export const postEventRouter = Router()

async function managedEvent(user: CurrentUser, id: string) {
  const ev = await prisma.event.findUnique({ where: { id } })
  if (!ev) throw notFound('Événement introuvable.')
  if (!canManage(user, ev)) throw forbidden()
  return ev
}

// ───────────── M6 — Hébergement (IN-07) ─────────────

route(
  postEventRouter,
  { method: 'put', path: '/events/:id/accommodation', tag: 'M6 · Hébergement', summary: 'Quota de places en résidence universitaire (organisateur)', auth: true, body: z.object({ quota: z.number().int().min(0).max(2000), info: z.string().trim().max(500).default('') }) },
  async ({ user, params, body }) => {
    const ev = await managedEvent(user, params.id)
    const booked = await prisma.accommodation.count({ where: { eventId: ev.id } })
    if (body.quota < booked) throw unprocessable(`Le quota ne peut pas être inférieur aux ${booked} places déjà réservées.`)
    await prisma.event.update({ where: { id: ev.id }, data: { accommodationQuota: body.quota, accommodationInfo: body.info } })
    await log({ actorId: user.id, action: 'accommodation.quota', entity: 'event', entityId: ev.id, data: { quota: body.quota } })
    return { quota: body.quota, booked, remaining: body.quota - booked, info: body.info }
  },
)

async function availability(eventId: string) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } })
  const booked = await prisma.accommodation.count({ where: { eventId } })
  const nightsMax = Math.round((ev.endDate.getTime() - ev.startDate.getTime()) / 86400_000) + 2
  return { quota: ev.accommodationQuota, booked, remaining: Math.max(0, ev.accommodationQuota - booked), info: ev.accommodationInfo, nightsMax }
}

route(
  postEventRouter,
  { method: 'get', path: '/events/:id/accommodation', tag: 'M6 · Hébergement', summary: 'Places disponibles en résidence', auth: false },
  async ({ params }) => availability(params.id),
)

route(
  postEventRouter,
  { method: 'get', path: '/registrations/:id/accommodation', tag: 'M6 · Hébergement', summary: 'Ma réservation et les places disponibles', auth: false },
  async ({ req, user, params }) => {
    const { r } = await accessRegistration(req, user, params.id)
    const mine = await prisma.accommodation.findUnique({ where: { registrationId: r.id } })
    return { ...(await availability(r.eventId)), mine: mine ? { nights: mine.nights, at: mine.createdAt } : null }
  },
)

route(
  postEventRouter,
  {
    method: 'post',
    path: '/registrations/:id/accommodation',
    tag: 'M6 · Hébergement',
    summary: 'Réserve une place en résidence (inscription payée), dans la limite du quota',
    description: 'Le quota est vérifié sous verrou de l’événement : deux demandes simultanées pour la dernière place n’en obtiennent qu’une.',
    auth: false,
    body: z.object({ nights: z.number().int().min(1).max(14) }),
    status: 201,
  },
  async ({ req, user, params, body }) => {
    const { r, rel } = await accessRegistration(req, user, params.id)
    if (rel !== 'owner') throw forbidden('Seul le participant réserve son hébergement.')
    if (r.status !== 'PAID') throw unprocessable('L’hébergement se réserve après le paiement de l’inscription.')
    const a = await availability(r.eventId)
    if (body.nights > a.nightsMax) throw badRequest(`Au plus ${a.nightsMax} nuits pour cet événement.`)
    const booking = await prisma.$transaction(async (db) => {
      await db.$queryRaw`SELECT id FROM "Event" WHERE id = ${r.eventId} FOR UPDATE`
      if (await db.accommodation.findUnique({ where: { registrationId: r.id } })) throw conflict('Vous avez déjà une place réservée.')
      const ev = await db.event.findUniqueOrThrow({ where: { id: r.eventId } })
      const booked = await db.accommodation.count({ where: { eventId: r.eventId } })
      if (booked >= ev.accommodationQuota) throw unprocessable('Plus de place disponible en résidence universitaire pour cet événement.')
      return db.accommodation.create({ data: { eventId: r.eventId, registrationId: r.id, nights: body.nights } })
    })
    await log({ actorId: user?.id ?? null, action: 'accommodation.booked', entity: 'registration', entityId: r.id, data: { nights: body.nights } })
    await notify({ userId: r.userId, email: r.email, subject: `Hébergement confirmé — ${r.event.title}`, body: `Une place en résidence universitaire vous est réservée pour ${body.nights} nuit(s).`, link: `/inscription/${r.id}` })
    return { nights: booking.nights, ...(await availability(r.eventId)) }
  },
)

route(
  postEventRouter,
  { method: 'delete', path: '/registrations/:id/accommodation', tag: 'M6 · Hébergement', summary: 'Libère ma place en résidence', auth: false },
  async ({ req, user, params }) => {
    const { r, rel } = await accessRegistration(req, user, params.id)
    if (rel !== 'owner') throw forbidden()
    await prisma.accommodation.deleteMany({ where: { registrationId: r.id } })
    await log({ actorId: user?.id ?? null, action: 'accommodation.cancelled', entity: 'registration', entityId: r.id })
    return availability(r.eventId)
  },
)

// ───────────── M7 — Versions finales (PO-01) ─────────────

route(
  postEventRouter,
  { method: 'post', path: '/submissions/:id/final', tag: 'M7 · Post-événement', summary: 'Dépôt de la version finale (auteur, communication acceptée, PDF)', auth: true, multipart: true, pre: [upload.single('file')], body: z.object({}).passthrough() },
  async ({ req, user, params }) => {
    const s = await loadSubmission(params.id)
    if (relationTo(user, s) !== 'author') throw forbidden()
    if (s.status !== 'ACCEPTED') throw unprocessable('La version finale se dépose après l’acceptation de la communication.')
    const file = req.file
    if (!file || !isPdf(file.buffer)) throw badRequest('Joignez la version finale au format PDF.')
    const key = await saveFile('finals', file.buffer)
    await prisma.submission.update({ where: { id: s.id }, data: { finalKey: key, finalName: file.originalname.slice(0, 160), finalAt: new Date() } })
    await log({ actorId: user.id, action: 'submission.final', entity: 'submission', entityId: s.id })
    return { final: { name: file.originalname, at: new Date() } }
  },
)

// ───────────── M7 — Livre d'actes (PO-01) ─────────────

async function canReadPostEvent(user: CurrentUser, ev: Event) {
  if (canManage(user, ev) || user.profile === 'N3_RECTORATE' || user.profile === 'ADMIN') return true
  if (user.profile === 'N2_FACULTY' && user.facultyId === ev.facultyId) return true
  return !!(await prisma.committeeMember.findFirst({ where: { eventId: ev.id, userId: user.id, role: 'PRESIDENT' } }))
}

async function acceptedPapers(eventId: string) {
  return prisma.submission.findMany({
    where: { eventId, status: 'ACCEPTED' },
    include: { authors: { orderBy: { position: 'asc' } }, theme: true },
    orderBy: [{ theme: { position: 'asc' } }, { number: 'asc' }],
  })
}

function proceedingsDto(p: Awaited<ReturnType<typeof prisma.proceedings.findUnique>>) {
  if (!p) return null
  return { pages: p.pages, papers: p.papers, reference: p.isbn, generatedAt: p.generatedAt, bib: p.bibId ? { id: p.bibId, citation: p.bibCitation, at: p.bibAt } : null, asjp: p.asjpId ? { id: p.asjpId, doi: p.doi, at: p.asjpAt } : null, reportSentAt: p.reportSentAt }
}

route(
  postEventRouter,
  { method: 'get', path: '/events/:id/post-event', tag: 'M7 · Post-événement', summary: 'État du post-événement : versions finales, actes, BIB, ASJP, rapport', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id } })
    if (!ev) throw notFound()
    if (!(await canReadPostEvent(user, ev))) throw forbidden()
    const papers = await acceptedPapers(ev.id)
    const p = await prisma.proceedings.findUnique({ where: { eventId: ev.id } })
    return {
      eventOver: isEventOver(ev),
      manage: canManage(user, ev),
      accepted: papers.length,
      finals: papers.filter((x) => x.finalKey).length,
      papers: papers.map((x) => ({ number: x.number, title: x.title, authors: x.authors.map((a) => a.fullName).join(', '), theme: x.theme.name, final: !!x.finalKey })),
      proceedings: proceedingsDto(p),
      accommodation: await availability(ev.id),
    }
  },
)

route(
  postEventRouter,
  { method: 'post', path: '/events/:id/proceedings', tag: 'M7 · Post-événement', summary: 'Génère le livre d’actes (PDF avec couverture et sommaire) à partir des versions finales', auth: true },
  async ({ user, params }) => {
    const ev = await managedEvent(user, params.id)
    const papers = (await acceptedPapers(ev.id)).filter((x) => x.finalKey)
    if (!papers.length) throw unprocessable('Aucune version finale déposée : le livre d’actes ne peut pas être généré.')
    const finals = await Promise.all(papers.map(async (x) => LibPDF.load(await readFile(x.finalKey!), { ignoreEncryption: true })))
    // Couverture (1 page) + sommaire (1 page par 20 articles), puis les articles.
    const tocPages = Math.ceil(papers.length / 20)
    let page = 1 + tocPages + 1
    const toc = papers.map((x, i) => {
      const start = page
      page += finals[i].getPageCount()
      return { title: x.title, authors: x.authors.map((a) => a.fullName).join(', '), theme: x.theme.name, start }
    })
    const year = ev.startDate.getUTCFullYear()
    const reference = `ACTES-${ev.slug.toUpperCase()}`
    const front = await buildPdf((d) => {
      d.rect(0, 0, d.page.width, d.page.height).fill('#0b4b5c')
      d.fillColor('#ffffff').font('Helvetica-Bold').fontSize(14).text('Université Badji Mokhtar – Annaba', 60, 120, { width: d.page.width - 120, align: 'center' })
      d.fontSize(30).text('Actes', 60, 220, { width: d.page.width - 120, align: 'center' })
      d.fontSize(18).text(ev.title, 60, 280, { width: d.page.width - 120, align: 'center' })
      d.font('Helvetica').fontSize(12).text(`${TYPE_LABELS[ev.type]} · ${ev.location}`, 60, d.y + 20, { width: d.page.width - 120, align: 'center' })
      d.text(`${papers.length} communications · ${year}`, 60, d.y + 6, { width: d.page.width - 120, align: 'center' })
      d.fontSize(9).text(`Référence ${reference}`, 60, d.page.height - 90, { width: d.page.width - 120, align: 'center' })
      for (let t = 0; t < tocPages; t++) {
        d.addPage()
        header(d, 'Sommaire', ev.title)
        for (const e of toc.slice(t * 20, t * 20 + 20)) {
          const y = d.y
          d.font('Helvetica-Bold').fontSize(10).fillColor('#14212b').text(e.title, 50, y, { width: 440 })
          d.font('Helvetica-Bold').text(String(e.start), 500, y, { width: 45, align: 'right' })
          d.font('Helvetica').fontSize(9).fillColor('#4b5b66').text(`${e.authors} — ${e.theme}`, 50, d.y + 1, { width: 440 })
          d.moveDown(0.6)
        }
      }
    })
    const book = await LibPDF.create()
    book.setTitle(`Actes — ${ev.title}`)
    book.setAuthor('Université Badji Mokhtar – Annaba')
    book.setProducer('R6')
    for (const src of [await LibPDF.load(front), ...finals]) {
      const pages = await book.copyPages(src, src.getPageIndices())
      pages.forEach((pg) => book.addPage(pg))
    }
    const font = await book.embedFont(StandardFonts.Helvetica)
    book.getPages().forEach((pg, i) => {
      if (i === 0) return
      pg.drawText(String(i + 1), { x: pg.getWidth() / 2 - 6, y: 18, size: 9, font, color: rgb(0.3, 0.36, 0.4) })
    })
    const buf = Buffer.from(await book.save())
    const key = await saveFile('proceedings', buf)
    const data = { storageKey: key, pages: book.getPageCount(), papers: papers.length, isbn: reference, generatedAt: new Date(), bibId: null, bibCitation: null, bibAt: null, asjpId: null, doi: null, asjpAt: null }
    const p = await prisma.proceedings.upsert({ where: { eventId: ev.id }, create: { eventId: ev.id, ...data }, update: data })
    await log({ actorId: user.id, action: 'proceedings.generated', entity: 'event', entityId: ev.id, data: { papers: papers.length, pages: p.pages } })
    return { proceedings: proceedingsDto(p), toc }
  },
)

route(
  postEventRouter,
  { method: 'get', path: '/events/:id/proceedings/file-url', tag: 'M7 · Post-événement', summary: 'URL signée et temporaire du livre d’actes', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id } })
    if (!ev) throw notFound()
    if (!(await canReadPostEvent(user, ev))) throw forbidden()
    const p = await prisma.proceedings.findUnique({ where: { eventId: ev.id } })
    if (!p) throw notFound('Le livre d’actes n’a pas encore été généré.')
    return signFile(p.storageKey, `actes-${ev.slug}.pdf`)
  },
)

// ───────────── BIB et ASJP (API simulées, PO-02 / PO-03) ─────────────

/** Mock de la bibliothèque universitaire (BIB) : archive le document et renvoie sa notice. */
export function bibArchive(input: { title: string; editor: string; year: number; pages: number; papers: number; reference: string; checksum: string }) {
  const id = `BIB-${input.year}-${randomCode(6)}`
  const citation = `${input.title}. Actes. ${input.editor}, ${input.year}, ${input.pages} p. Réf. ${input.reference}. Cote ${id}.`
  return { id, citation, archivedAt: new Date().toISOString(), checksum: input.checksum }
}

/** Mock de l'ASJP (CERIST) : enregistre les actes pour indexation et attribue un DOI de test. */
export function asjpSubmit(input: { bibId: string; slug: string; year: number }) {
  return { id: `ASJP-${randomCode(8)}`, doi: `10.5555/r6.${input.slug}`, status: 'INDEXATION_EN_COURS', receivedAt: new Date().toISOString(), bibId: input.bibId }
}

route(
  postEventRouter,
  { method: 'post', path: '/mock/bib/records', tag: 'Mocks externes', summary: 'BIB simulée : archivage d’un document avec notice bibliographique', auth: false, body: z.object({ title: z.string(), editor: z.string(), year: z.number().int(), pages: z.number().int(), papers: z.number().int(), reference: z.string(), checksum: z.string() }), status: 201 },
  async ({ body }) => bibArchive(body),
)

route(
  postEventRouter,
  { method: 'post', path: '/mock/asjp/submissions', tag: 'Mocks externes', summary: 'ASJP simulée : transmission pour indexation, DOI de test', auth: false, body: z.object({ bibId: z.string(), slug: z.string(), year: z.number().int() }), status: 201 },
  async ({ body }) => asjpSubmit(body),
)

route(
  postEventRouter,
  { method: 'post', path: '/events/:id/proceedings/bib', tag: 'M7 · Post-événement', summary: 'Archive le livre d’actes dans BIB (API simulée) avec référencement bibliographique', auth: true },
  async ({ user, params }) => {
    const ev = await managedEvent(user, params.id)
    const p = await prisma.proceedings.findUnique({ where: { eventId: ev.id } })
    if (!p) throw unprocessable('Générez d’abord le livre d’actes.')
    if (p.bibId) return proceedingsDto(p)
    const checksum = crypto.createHash('sha256').update(await readFile(p.storageKey)).digest('hex')
    const out = bibArchive({ title: ev.title, editor: 'Université Badji Mokhtar – Annaba', year: ev.startDate.getUTCFullYear(), pages: p.pages, papers: p.papers, reference: p.isbn, checksum })
    const next = await prisma.proceedings.update({ where: { id: p.id }, data: { bibId: out.id, bibCitation: out.citation, bibAt: new Date() } })
    await log({ actorId: user.id, action: 'proceedings.bib', entity: 'event', entityId: ev.id, data: { bibId: out.id } })
    return proceedingsDto(next)
  },
)

route(
  postEventRouter,
  { method: 'post', path: '/events/:id/proceedings/asjp', tag: 'M7 · Post-événement', summary: 'Transmet les actes archivés à ASJP pour indexation (API simulée)', auth: true },
  async ({ user, params }) => {
    const ev = await managedEvent(user, params.id)
    const p = await prisma.proceedings.findUnique({ where: { eventId: ev.id } })
    if (!p?.bibId) throw unprocessable('Archivez d’abord les actes dans BIB.')
    if (p.asjpId) return proceedingsDto(p)
    const out = asjpSubmit({ bibId: p.bibId, slug: ev.slug, year: ev.startDate.getUTCFullYear() })
    const next = await prisma.proceedings.update({ where: { id: p.id }, data: { asjpId: out.id, doi: out.doi, asjpAt: new Date() } })
    await log({ actorId: user.id, action: 'proceedings.asjp', entity: 'event', entityId: ev.id, data: { asjpId: out.id, doi: out.doi } })
    return proceedingsDto(next)
  },
)

// ───────────── Rapport final (PO-04) ─────────────

export async function finalReport(eventId: string) {
  const ev = await prisma.event.findUniqueOrThrow({
    where: { id: eventId },
    include: {
      organizer: true,
      faculty: true,
      themes: { orderBy: { position: 'asc' } },
      registrations: { include: { accommodation: true } },
      submissions: { include: { assignments: { include: { evaluation: true } }, theme: true } },
      proceedings: true,
    },
  })
  const regs = ev.registrations
  const paid = regs.filter((r) => r.status === 'PAID')
  const present = regs.filter((r) => r.checkedInAt)
  const cats = (['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((c) => ({
    label: CATEGORY_LABELS[c],
    registered: regs.filter((r) => r.category === c).length,
    paid: paid.filter((r) => r.category === c).length,
    present: present.filter((r) => r.category === c).length,
    revenue: paid.filter((r) => r.category === c).reduce((s, r) => s + (num(r.amount) ?? 0), 0),
  }))
  const revenue = cats.reduce((s, c) => s + c.revenue, 0)
  const subs = ev.submissions
  const totals = subs.flatMap((s) => s.assignments.map((a) => num(a.evaluation?.total)).filter((x): x is number => x !== null))
  const count = (st: string) => subs.filter((s) => s.status === st).length
  const decided = count('ACCEPTED') + count('REJECTED') + count('MINOR_REVISION')
  return {
    event: { title: ev.title, type: TYPE_LABELS[ev.type], dates: `du ${ev.startDate.toISOString().slice(0, 10)} au ${ev.endDate.toISOString().slice(0, 10)}`, location: ev.location, organizer: fullName(ev.organizer), faculty: ev.faculty.name, budgetCode: ev.budgetCode },
    participation: { registered: regs.length, paid: paid.length, present: present.length, attendanceRate: paid.length ? Math.round((present.length / paid.length) * 100) : 0, external: regs.filter((r) => !/Badji Mokhtar/i.test(r.institution)).length, accommodation: regs.filter((r) => r.accommodation).length, accommodationQuota: ev.accommodationQuota, categories: cats },
    financial: { budgetEstimated: num(ev.budgetEstimated) ?? 0, budgetAllocated: num(ev.budgetAllocated) ?? 0, revenue, pendingPayments: regs.length - paid.length },
    scientific: {
      submissions: subs.length,
      accepted: count('ACCEPTED'),
      minorRevision: count('MINOR_REVISION'),
      rejected: count('REJECTED'),
      acceptanceRate: decided ? Math.round((count('ACCEPTED') / decided) * 100) : 0,
      averageScore: avg(totals),
      evaluations: totals.length,
      byTheme: ev.themes.map((t) => ({ theme: t.name, submissions: subs.filter((s) => s.themeId === t.id).length, accepted: subs.filter((s) => s.themeId === t.id && s.status === 'ACCEPTED').length })),
      proceedings: ev.proceedings ? { pages: ev.proceedings.pages, papers: ev.proceedings.papers, bib: ev.proceedings.bibId, doi: ev.proceedings.doi } : null,
    },
  }
}

const dz = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} DA`

route(
  postEventRouter,
  { method: 'get', path: '/events/:id/final-report', tag: 'M7 · Post-événement', summary: 'Rapport final automatique (PDF) : bilan participatif, financier et scientifique', auth: true, produces: 'pdf' },
  async ({ user, params, res }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id } })
    if (!ev) throw notFound()
    if (!(await canReadPostEvent(user, ev))) throw forbidden()
    const r = await finalReport(ev.id)
    const pdf = await buildPdf((d) => {
      header(d, 'Rapport final', `${r.event.title}`)
      const h2 = (t: string) => d.moveDown(0.8).font('Helvetica-Bold').fontSize(13).fillColor('#0b4b5c').text(t, 50).moveDown(0.3).font('Helvetica').fontSize(10).fillColor('#14212b')
      const line = (k: string, v: string) => {
        const y = d.y
        d.fillColor('#4b5b66').text(k, 50, y, { width: 230 })
        d.fillColor('#14212b').font('Helvetica-Bold').text(v, 290, y, { width: 255 })
        d.font('Helvetica').moveDown(0.25)
      }
      line('Type', r.event.type)
      line('Dates', r.event.dates)
      line('Lieu', r.event.location)
      line('Organisateur', `${r.event.organizer} — ${r.event.faculty}`)
      if (r.event.budgetCode) line('Code budgétaire', r.event.budgetCode)
      h2('1. Bilan participatif')
      line('Inscrits / payés / présents', `${r.participation.registered} / ${r.participation.paid} / ${r.participation.present}`)
      line('Taux de présence (sur les payés)', `${r.participation.attendanceRate} %`)
      line('Participants extérieurs à l’université', String(r.participation.external))
      line('Hébergement en résidence', `${r.participation.accommodation} / ${r.participation.accommodationQuota} places`)
      for (const c of r.participation.categories) line(`  ${c.label}`, `${c.registered} inscrits, ${c.paid} payés, ${c.present} présents`)
      h2('2. Bilan financier')
      line('Budget demandé', dz(r.financial.budgetEstimated))
      line('Budget accordé (N3)', dz(r.financial.budgetAllocated))
      line('Recettes des inscriptions', dz(r.financial.revenue))
      for (const c of r.participation.categories) line(`  ${c.label}`, dz(c.revenue))
      line('Inscriptions non réglées', String(r.financial.pendingPayments))
      h2('3. Bilan scientifique')
      line('Communications soumises', String(r.scientific.submissions))
      line('Acceptées / révision mineure / refusées', `${r.scientific.accepted} / ${r.scientific.minorRevision} / ${r.scientific.rejected}`)
      line('Taux d’acceptation', `${r.scientific.acceptanceRate} %`)
      line('Évaluations rendues, note moyenne', `${r.scientific.evaluations}, ${r.scientific.averageScore ?? '—'} / 20`)
      for (const t of r.scientific.byTheme) line(`  ${t.theme}`, `${t.submissions} soumises, ${t.accepted} acceptées`)
      line('Livre d’actes', r.scientific.proceedings ? `${r.scientific.proceedings.papers} articles, ${r.scientific.proceedings.pages} pages${r.scientific.proceedings.bib ? `, BIB ${r.scientific.proceedings.bib}` : ''}${r.scientific.proceedings.doi ? `, DOI ${r.scientific.proceedings.doi}` : ''}` : 'non généré')
      d.moveDown(1).fontSize(8).fillColor('#4b5b66').text(`Rapport généré automatiquement le ${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' }).format(new Date())} par la plateforme R6.`, 50)
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`rapport-final-${ev.slug}.pdf`))
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(pdf)
  },
)

route(
  postEventRouter,
  { method: 'post', path: '/events/:id/final-report/send', tag: 'M7 · Post-événement', summary: 'Envoie le rapport final au doyen (N2) et au rectorat (N3) — après l’événement', auth: true },
  async ({ user, params }) => {
    const ev = await managedEvent(user, params.id)
    if (!isEventOver(ev)) throw unprocessable('Le rapport final est envoyé après la fin de l’événement.')
    const recipients = await prisma.user.findMany({ where: { OR: [{ profile: 'N3_RECTORATE' }, { profile: 'N2_FACULTY', facultyId: ev.facultyId }] } })
    const r = await finalReport(ev.id)
    for (const u of recipients) {
      await notify({ userId: u.id, email: u.email, subject: `Rapport final — ${ev.title}`, body: `${r.participation.present} présents sur ${r.participation.registered} inscrits ; recettes ${dz(r.financial.revenue)} ; ${r.scientific.accepted} communications acceptées sur ${r.scientific.submissions}.`, link: `/espace/evenements/${ev.id}` })
    }
    await prisma.proceedings.updateMany({ where: { eventId: ev.id }, data: { reportSentAt: new Date() } })
    await log({ actorId: user.id, action: 'report.sent', entity: 'event', entityId: ev.id, data: { recipients: recipients.map((u) => u.email) } })
    return { sentTo: recipients.map((u) => fullName(u)) }
  },
)

route(
  postEventRouter,
  { method: 'get', path: '/events/:id/final-report/data', tag: 'M7 · Post-événement', summary: 'Données du rapport final (JSON)', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id } })
    if (!ev) throw notFound()
    if (!(await canReadPostEvent(user, ev))) throw forbidden()
    return finalReport(ev.id)
  },
)
