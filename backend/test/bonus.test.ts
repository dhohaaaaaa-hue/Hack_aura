/**
 * Bonus M6 (IN-07) et M7 (PO-01 à PO-04), vérifiés par l'API :
 * - IN-07 : « le quota de places est respecté », y compris sous des demandes simultanées ;
 * - PO-01 : livre d'actes PDF (communications acceptées) ;
 * - PO-02 / PO-03 : dépôts BIB et ASJP simulés, refusés tant que les actes ne sont pas générés ;
 * - PO-04 : rapport final PDF, réservé à l'organisateur, au doyen et au Rectorat.
 */
import { createHash, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/common/prisma.js'
import { ACCOUNTS, anon, inDays, login } from './helpers.js'

const binary = (res: NodeJS.ReadableStream & { setEncoding: (e: string) => void; on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

/** Donne à des inscriptions confirmées un jeton d'accès connu (accès sans compte, comme après l'inscription). */
async function confirmedRegistrationsWithTokens(eventId: string, n: number) {
  const regs = await prisma.registration.findMany({ where: { eventId, status: 'CONFIRMED' }, take: n, orderBy: { createdAt: 'asc' } })
  expect(regs.length).toBe(n)
  return Promise.all(
    regs.map(async (r) => {
      const token = randomBytes(16).toString('hex')
      await prisma.registration.update({ where: { id: r.id }, data: { accessTokenHash: createHash('sha256').update(token).digest('hex') } })
      return { ref: r.reference, token }
    }),
  )
}

describe('M6 — hébergement en résidence universitaire (IN-07)', () => {
  it('le quota est respecté même si les demandes arrivent en même temps', async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { slug: 'ciia-2027' } })
    const organizer = await login(ACCOUNTS.organizer)
    const created = await organizer.post(`/api/events/${ev.id}/accommodations`).send({
      name: 'Résidence universitaire de test (quota 2)',
      address: 'Sidi Amar, Annaba',
      kind: 'Résidence universitaire',
      totalRooms: 2,
      pricePerNight: 0,
      checkInFrom: inDays(-1),
      checkOutUntil: inDays(200),
    })
    expect(created.status).toBe(201)
    const accId = created.body.id

    // Un participant ne peut pas créer d'hébergement
    expect((await (await login(ACCOUNTS.author)).post(`/api/events/${ev.id}/accommodations`).send({ ...created.body, name: 'Pirate' })).status).toBe(403)

    // 5 demandes simultanées d'une chambre pour 2 places
    const regs = await confirmedRegistrationsWithTokens(ev.id, 5)
    const results = await Promise.all(
      regs.map((r) =>
        anon()
          .post(`/api/accommodations/${accId}/reservations`)
          .set('X-R6-Client', 'test')
          .set('X-Registration-Token', r.token)
          .send({ registrationRef: r.ref, rooms: 1, checkIn: inDays(10), checkOut: inDays(12) }),
      ),
    )
    const statuses = results.map((r) => r.status).sort()
    expect(statuses).toEqual([201, 201, 409, 409, 409])
    expect(await prisma.accommodationReservation.count({ where: { accommodationId: accId, status: { in: ['REQUESTED', 'CONFIRMED'] } } })).toBe(2)

    // Le quota ne peut pas descendre sous les chambres réservées
    const lower = await organizer.put(`/api/accommodations/${accId}`).send({ ...created.body, totalRooms: 1 })
    expect(lower.status).toBe(409)

    // Une annulation libère une place, qui peut être reprise
    const winner = regs[results.findIndex((r) => r.status === 201)]
    const loser = regs[results.findIndex((r) => r.status === 409)]
    const reservationId = results.find((r) => r.status === 201)!.body.id
    const cancel = await anon().post(`/api/reservations/${reservationId}/status`).set('X-R6-Client', 'test').set('X-Registration-Token', winner.token).send({ status: 'CANCELLED' })
    expect(cancel.status).toBe(200)
    const retry = await anon()
      .post(`/api/accommodations/${accId}/reservations`)
      .set('X-R6-Client', 'test')
      .set('X-Registration-Token', loser.token)
      .send({ registrationRef: loser.ref, rooms: 1, checkIn: inDays(10), checkOut: inDays(12) })
    expect(retry.status).toBe(201)
    const pub = await anon().get(`/api/events/${ev.id}/accommodations`)
    expect(pub.body.find((a: { id: string }) => a.id === accId)).toMatchObject({ totalRooms: 2, bookedRooms: 2, availableRooms: 0 })
  })

  it('un tiers ne peut pas réserver avec l’inscription d’un autre', async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { slug: 'ciia-2027' } })
    const acc = await prisma.accommodation.findFirstOrThrow({ where: { eventId: ev.id } })
    const [r] = await confirmedRegistrationsWithTokens(ev.id, 1)
    const res = await anon()
      .post(`/api/accommodations/${acc.id}/reservations`)
      .set('X-R6-Client', 'test')
      .set('X-Registration-Token', 'mauvais-jeton')
      .send({ registrationRef: r.ref, rooms: 1, checkIn: inDays(10), checkOut: inDays(12) })
    expect(res.status).toBe(403)
  })
})

describe('M7 — actes, archivage BIB et ASJP simulés, rapport final (PO-01 à PO-04)', () => {
  it('génère les actes, puis les dépose à la BIB et à ASJP (simulés)', async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { slug: 'jsi-2026' } })
    const accepted = await prisma.submission.count({ where: { eventId: ev.id, status: 'ACCEPTED' } })
    expect(accepted).toBeGreaterThan(0)
    const organizer = await login(ACCOUNTS.organizer)

    // Un évaluateur ne peut pas éditer les actes
    expect((await (await login(ACCOUNTS.laurent)).post(`/api/events/${ev.id}/proceedings/generate`).send({})).status).toBe(403)

    // Dépôt impossible avant la génération des actes
    await prisma.proceedings.deleteMany({ where: { eventId: ev.id } })
    expect((await organizer.post(`/api/events/${ev.id}/archives/bib`)).status).toBe(422)

    const dois = await organizer.post(`/api/events/${ev.id}/dois`).send({ prefix: '10.99999' })
    expect(dois.status).toBe(200)
    expect(dois.body.simulated).toBe(true)

    const gen = await organizer.post(`/api/events/${ev.id}/proceedings/generate`).send({ isbn: '978-9931-000-00-0' })
    expect(gen.status).toBe(200)
    expect(gen.body.papers).toBe(accepted)

    const pdf = await anon().get(`/api/events/${ev.id}/proceedings.pdf`).buffer(true).parse(binary as never)
    expect(pdf.status).toBe(200)
    expect(pdf.headers['content-type']).toContain('application/pdf')
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')

    const bib = await anon().get(`/api/events/${ev.id}/bibliography.bib`)
    expect(bib.status).toBe(200)
    expect((bib.text.match(/@inproceedings\{/g) ?? []).length).toBe(accepted)
    expect(bib.text).toContain('doi       = {10.99999/')

    for (const target of ['bib', 'asjp'] as const) {
      const dep = await organizer.post(`/api/events/${ev.id}/archives/${target}`)
      expect(dep.status).toBe(200)
      expect(dep.body).toMatchObject({ status: 'ACCEPTED', simulated: true })
      expect(dep.body.response.receivedRecords).toBe(accepted)
      expect(dep.body.externalRef).toMatch(target === 'bib' ? /^BIB-UBMA-/ : /^ASJP-\d{4}-/)
    }
    expect(await prisma.archiveDeposit.count({ where: { eventId: ev.id } })).toBe(2)
    expect(await prisma.auditLog.count({ where: { entityId: ev.id, action: { in: ['archive.bib', 'archive.asjp', 'proceedings.generate'] } } })).toBeGreaterThanOrEqual(3)
  })

  it('rapport final PDF : organisateur, doyen et Rectorat seulement', async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { slug: 'jsi-2026' } })
    for (const who of [ACCOUNTS.organizer, ACCOUNTS.dean, ACCOUNTS.rectorate]) {
      const r = await (await login(who)).get(`/api/events/${ev.id}/final-report`).buffer(true).parse(binary as never)
      expect(r.status, who).toBe(200)
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    }
    for (const who of [ACCOUNTS.laurent, ACCOUNTS.author, ACCOUNTS.ats]) {
      expect((await (await login(who)).get(`/api/events/${ev.id}/final-report`)).status, who).toBe(403)
    }
  })

  it('W4 — clôture horodatée, relance des versions définitives et envoi du rapport au doyen et au Rectorat', async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { slug: 'jsi-2026' } })
    const organizer = await login(ACCOUNTS.organizer)

    // Suivi : réservé à ceux qui pilotent ou reçoivent le rapport
    const closure = await organizer.get(`/api/events/${ev.id}/closure`)
    expect(closure.status).toBe(200)
    expect(closure.body.steps.map((s: { key: string }) => s.key)).toEqual(['final', 'proceedings', 'bib', 'asjp', 'report'])
    expect((await (await login(ACCOUNTS.dean)).get(`/api/events/${ev.id}/closure`)).status).toBe(200)
    expect((await (await login(ACCOUNTS.author)).get(`/api/events/${ev.id}/closure`)).status).toBe(403)

    // Relance : seuls les déposants sans version définitive sont notifiés
    const missing = closure.body.finalVersions.expected - closure.body.finalVersions.received
    const remind = await organizer.post(`/api/events/${ev.id}/final-versions/remind`).send({})
    if (missing > 0) {
      expect(remind.status).toBe(200)
      expect(remind.body.reminded).toBe(missing)
    } else {
      expect(remind.status).toBe(409)
    }
    expect((await (await login(ACCOUNTS.author)).post(`/api/events/${ev.id}/final-versions/remind`).send({})).status).toBe(403)

    // Envoi du rapport final : doyen de la faculté + Rectorat notifiés, étape horodatée
    expect((await (await login(ACCOUNTS.dean)).post(`/api/events/${ev.id}/final-report/send`).send({})).status).toBe(403)
    const before = await prisma.notification.count({ where: { eventId: ev.id, type: 'event.final_report' } })
    const sent = await organizer.post(`/api/events/${ev.id}/final-report/send`).send({})
    expect(sent.status).toBe(200)
    expect(sent.body.sent).toBeGreaterThanOrEqual(2)
    expect(await prisma.notification.count({ where: { eventId: ev.id, type: 'event.final_report' } })).toBe(before + sent.body.sent)
    const deanUser = await prisma.user.findFirstOrThrow({ where: { email: ACCOUNTS.dean } })
    expect(await prisma.notification.count({ where: { eventId: ev.id, type: 'event.final_report', userId: deanUser.id } })).toBeGreaterThan(0)
    const after = await organizer.get(`/api/events/${ev.id}/closure`)
    const report = after.body.steps.find((s: { key: string }) => s.key === 'report')
    expect(report.done).toBe(true)
    expect(Number.isNaN(Date.parse(report.at))).toBe(false)
  })
})
