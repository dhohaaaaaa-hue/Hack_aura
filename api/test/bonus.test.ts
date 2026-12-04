import { PDFDocument } from 'pdf-lib'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { finalReport } from '../src/modules/postevent.js'
import { ACCOUNTS, anon, app, login, makePdf } from './helpers.js'

const ciia = () => prisma.event.findFirstOrThrow({ where: { title: { contains: 'CIIA' } } })

describe('M6 — hébergement (IN-07) : le quota est respecté', () => {
  it('réserve, refuse au-delà du quota, même en concurrence', async () => {
    const ev = await ciia()
    const org = await login(ACCOUNTS.organizer)
    const booked = await prisma.accommodation.count({ where: { eventId: ev.id } })
    expect((await org.put(`/api/events/${ev.id}/accommodation`).send({ quota: booked - 1 })).status).toBe(422)
    // Il reste exactement une place.
    expect((await org.put(`/api/events/${ev.id}/accommodation`).send({ quota: booked + 1, info: 'Résidence Sidi Amar' })).body.remaining).toBe(1)
    // L'étudiant (payé, sans place) et un participant payé sans place demandent en même temps.
    const student = await login(ACCOUNTS.student)
    const mine = (await student.get('/api/registrations/mine')).body.find((r: { event: { id: string } }) => r.event.id === ev.id)
    expect((await anon().get(`/api/registrations/${mine.id}/accommodation`)).status).toBe(401)
    const other = await prisma.registration.findFirstOrThrow({ where: { eventId: ev.id, status: 'PAID', accommodation: null, userId: null } })
    const { accessKeyFor } = await import('../src/modules/registrations.js')
    const [a, b] = await Promise.all([
      student.post(`/api/registrations/${mine.id}/accommodation`).send({ nights: 2 }),
      request(app).post(`/api/registrations/${other.id}/accommodation`).set('X-R6-Client', 't').set('X-Registration-Key', accessKeyFor(other.reference)).send({ nights: 2 }),
    ])
    expect([a.status, b.status].sort()).toEqual([201, 422])
    expect(await prisma.accommodation.count({ where: { eventId: ev.id } })).toBe(booked + 1)
    // Une inscription non payée ne peut pas réserver.
    const pending = await prisma.registration.findFirstOrThrow({ where: { eventId: ev.id, status: 'PENDING_PAYMENT', userId: null } })
    expect((await request(app).post(`/api/registrations/${pending.id}/accommodation`).set('X-R6-Client', 't').set('X-Registration-Key', accessKeyFor(pending.reference)).send({ nights: 1 })).status).toBe(422)
    // Libérer une place la rend disponible.
    const winner = a.status === 201 ? { agent: student, id: mine.id } : null
    if (winner) {
      expect((await winner.agent.delete(`/api/registrations/${winner.id}/accommodation`)).body.remaining).toBe(1)
    }
  })
})

describe('M7 — post-événement (PO-01 à PO-04)', () => {
  it('version finale : auteur d’une communication acceptée uniquement', async () => {
    const ev = await ciia()
    const accepted = await prisma.submission.findFirstOrThrow({ where: { eventId: ev.id, status: 'ACCEPTED', submitter: { email: ACCOUNTS.authorUsthb } } }).catch(() => null)
    const any = accepted ?? (await prisma.submission.findFirstOrThrow({ where: { eventId: ev.id, status: 'ACCEPTED' }, include: { submitter: true } }))
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: any.submitterId } })
    const author = await login(owner.email)
    const res = await author.post(`/api/submissions/${any.id}/final`).attach('file', await makePdf(), 'final.pdf')
    expect(res.status).toBe(200)
    expect((await author.post(`/api/submissions/${any.id}/final`).attach('file', Buffer.from('pas un pdf'), 'x.pdf')).status).toBe(400)
    const rejected = await prisma.submission.findFirst({ where: { eventId: ev.id, status: { not: 'ACCEPTED' }, submitterId: owner.id } })
    if (rejected) expect((await author.post(`/api/submissions/${rejected.id}/final`).attach('file', await makePdf(), 'f.pdf')).status).toBe(422)
    expect((await (await login(ACCOUNTS.evaluator)).post(`/api/submissions/${any.id}/final`).attach('file', await makePdf(), 'f.pdf')).status).toBe(403)
  })

  it('livre d’actes avec sommaire, archivage BIB puis ASJP (mocks), rapport final envoyé à N2 et N3', async () => {
    const ev = await ciia()
    const org = await login(ACCOUNTS.organizer)
    // ASJP avant BIB : refusé.
    expect((await org.post(`/api/events/${ev.id}/proceedings/bib`)).status).toBe(422)
    const gen = await org.post(`/api/events/${ev.id}/proceedings`)
    expect(gen.status).toBe(200)
    const finals = await prisma.submission.count({ where: { eventId: ev.id, status: 'ACCEPTED', finalKey: { not: null } } })
    expect(gen.body.proceedings.papers).toBe(finals)
    expect(gen.body.toc[0].start).toBe(3) // couverture + sommaire
    const url = (await org.get(`/api/events/${ev.id}/proceedings/file-url`)).body.url
    const file = await anon().get(url).buffer(true).parse(((res: NodeJS.ReadableStream, cb: (e: null, b: Buffer) => void) => {
      const c: Buffer[] = []
      res.on('data', (x: Buffer) => c.push(x))
      res.on('end', () => cb(null, Buffer.concat(c)))
    }) as never)
    const pdf = await PDFDocument.load(file.body as Buffer)
    expect(pdf.getPageCount()).toBe(gen.body.proceedings.pages)
    expect(pdf.getTitle()).toContain('Actes')
    // Un évaluateur ne gère pas les actes.
    expect((await (await login(ACCOUNTS.evaluator)).post(`/api/events/${ev.id}/proceedings`)).status).toBe(403)

    expect((await org.post(`/api/events/${ev.id}/proceedings/asjp`)).status).toBe(422)
    const bib = await org.post(`/api/events/${ev.id}/proceedings/bib`)
    expect(bib.body.bib.id).toMatch(/^BIB-/)
    expect(bib.body.bib.citation).toContain('Actes')
    const asjp = await org.post(`/api/events/${ev.id}/proceedings/asjp`)
    expect(asjp.body.asjp.doi).toMatch(/^10\.5555\//)
    // Idempotent : un second envoi ne change rien.
    expect((await org.post(`/api/events/${ev.id}/proceedings/asjp`)).body.asjp.id).toBe(asjp.body.asjp.id)

    const r = await finalReport(ev.id)
    expect(r.participation.registered).toBeGreaterThanOrEqual(30)
    expect(r.financial.revenue).toBeGreaterThan(0)
    expect(r.scientific.submissions).toBeGreaterThanOrEqual(12)
    expect(r.scientific.proceedings?.doi).toBe(asjp.body.asjp.doi)
    const report = await org.get(`/api/events/${ev.id}/final-report`)
    expect(report.headers['content-type']).toBe('application/pdf')
    // Le doyen de la faculté lit le rapport ; celui d'une autre faculté non.
    expect((await (await login(ACCOUNTS.dean)).get(`/api/events/${ev.id}/final-report/data`)).status).toBe(200)
    expect((await (await login(ACCOUNTS.deanFs)).get(`/api/events/${ev.id}/final-report/data`)).status).toBe(403)
    // Envoi : seulement après l'événement (la CIIA est à venir).
    expect((await org.post(`/api/events/${ev.id}/final-report/send`)).status).toBe(422)
    const past = await prisma.event.findFirstOrThrow({ where: { slug: { startsWith: 'methodes-numeriques-' } } })
    const sent = await org.post(`/api/events/${past.id}/final-report/send`)
    expect(sent.body.sentTo).toEqual(expect.arrayContaining(['Rachid Boukhalfa', 'Samia Belhadj']))
    const rect = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.rectorate } })
    expect(await prisma.notification.count({ where: { userId: rect.id, subject: { contains: 'Rapport final' } } })).toBeGreaterThan(0)
  })
})
