import crypto from 'node:crypto'
import type { Test } from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { signWebhook } from '../src/modules/registrations.js'
import { ACCOUNTS, anon, approvedEvent, binaryParser, login, type Agent } from './helpers.js'

const person = (over: Record<string, unknown> = {}) => ({
  category: 'ATTENDEE',
  firstName: 'Yasmine',
  lastName: 'Bekkouche',
  email: `y.bekkouche.${crypto.randomUUID().slice(0, 6)}@exemple.dz`,
  institution: 'Université de Constantine 1',
  consent: true,
  ...over,
})
const key = () => crypto.randomUUID() + crypto.randomUUID()
const C = (n: string) => anon().post(n).set('X-R6-Client', 'test')

describe('M4 — inscription et paiement simulé (W3, IN-01 à IN-03)', () => {
  let slug = ''
  let eventId = ''
  let org: Agent

  beforeAll(async () => {
    const ev = await approvedEvent({ title: 'Journée d’étude de test des inscriptions' })
    slug = ev.slug
    eventId = ev.id
    org = ev.org
  })

  it('IN-01 : le tarif dépend de la catégorie choisie', async () => {
    const amounts: Record<string, number> = {}
    for (const category of ['PRESENTER', 'ATTENDEE', 'STUDENT']) {
      const res = await C(`/api/public/events/${slug}/registrations`).send(person({ category }))
      expect(res.status).toBe(201)
      expect(res.body.registration.status).toBe('PENDING_PAYMENT')
      expect(res.body.accessKey).toBeTruthy()
      amounts[category] = res.body.registration.amount
    }
    expect(amounts).toEqual({ PRESENTER: 3000, ATTENDEE: 2000, STUDENT: 500 })
  })

  it('valide le formulaire et refuse un événement non publié', async () => {
    const bad = await C(`/api/public/events/${slug}/registrations`).send(person({ email: 'pas-un-email', consent: false }))
    expect(bad.status).toBe(400)
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['email', 'consent']))
    const draft = (await org.post('/api/events').send({ type: 'SEMINAR', title: 'Séminaire non publié pour test', description: 'x'.repeat(60), objectives: 'Objectifs du séminaire.', resources: 'Salle de réunion.', location: 'Annaba', startDate: '2027-05-01', endDate: '2027-05-01', budgetEstimated: 1000, themes: ['A'], fees: { PRESENTER: 1, ATTENDEE: 1, STUDENT: 1 } })).body
    expect((await C(`/api/public/events/${draft.slug}/registrations`).send(person())).status).toBe(404)
  })

  it('W3 : un premier paiement échoue, le second réussit sans doublon ; reçu PDF ; webhook rejoué sans effet', async () => {
    const p = person({ category: 'PRESENTER' })
    const reg = await C(`/api/public/events/${slug}/registrations`).send(p)
    const id = reg.body.registration.id
    const k = reg.body.accessKey
    // Sans clé ni compte : accès refusé.
    expect((await anon().get(`/api/registrations/${id}`)).status).toBe(401)
    expect((await anon().get(`/api/registrations/${id}`).set('X-Registration-Key', 'mauvaise-cle')).status).toBe(401)
    const withKey = (r: Test) => r.set('X-Registration-Key', k).set('X-R6-Client', 'test')

    // Essai 1 : refus bancaire.
    const k1 = key()
    const t1 = await withKey(anon().post(`/api/registrations/${id}/payments`)).send({ provider: 'CIB', idempotencyKey: k1 })
    expect(t1.status).toBe(201)
    // Même clé d'idempotence → même transaction.
    const t1bis = await withKey(anon().post(`/api/registrations/${id}/payments`)).send({ provider: 'CIB', idempotencyKey: k1 })
    expect(t1bis.status).toBe(200)
    expect(t1bis.body.transaction.reference).toBe(t1.body.transaction.reference)
    const ref1 = t1.body.transaction.reference
    // Une vraie carte (hors cartes de test) est refusée par la passerelle simulée.
    expect((await C(`/api/gateway/transactions/${ref1}/pay`).send({ cardNumber: '5105 1051 0510 5100', expiry: '12/30', cvv: '123', holder: 'Y B' })).status).toBe(422)
    const fail = await C(`/api/gateway/transactions/${ref1}/pay`).send({ cardNumber: '4000 0000 0000 0002', expiry: '12/30', cvv: '123', holder: 'Y B' })
    expect(fail.body.status).toBe('FAILED')
    let r = (await withKey(anon().get(`/api/registrations/${id}`))).body
    expect(r.status).toBe('PENDING_PAYMENT')
    expect(r.transactions[0]).toMatchObject({ status: 'FAILED', cardLast4: '0002' })
    expect(r.receipt).toBeNull()

    // Essai 2 : la banque ne répond pas → toujours en attente.
    const t2 = await withKey(anon().post(`/api/registrations/${id}/payments`)).send({ provider: 'EDAHABIA', idempotencyKey: key() })
    const pending = await C(`/api/gateway/transactions/${t2.body.transaction.reference}/pay`).send({ cardNumber: '4000000000000119', expiry: '12/30', cvv: '123', holder: 'Y B' })
    expect(pending.body.status).toBe('PENDING')
    expect((await withKey(anon().get(`/api/registrations/${id}`))).body.status).toBe('PENDING_PAYMENT')

    // Essai 3 : succès ; l'essai 2 resté en attente est abandonné.
    const t3 = await withKey(anon().post(`/api/registrations/${id}/payments`)).send({ provider: 'SATIM', idempotencyKey: key() })
    const ref3 = t3.body.transaction.reference
    const ok = await C(`/api/gateway/transactions/${ref3}/pay`).send({ cardNumber: '4242424242424242', expiry: '12/30', cvv: '123', holder: 'Y B' })
    expect(ok.body.status).toBe('SUCCEEDED')
    r = (await withKey(anon().get(`/api/registrations/${id}`))).body
    expect(r.status).toBe('PAID')
    expect(r.transactions.map((t: { status: string }) => t.status)).toEqual(['SUCCEEDED', 'FAILED', 'FAILED'])
    expect(r.transactions[1].failureReason).toMatch(/nouvel essai/)

    // Pas de doublon : une seule inscription, une seule transaction réussie, un seul reçu.
    expect(await prisma.registration.count({ where: { eventId, email: p.email } })).toBe(1)
    expect(await prisma.transaction.count({ where: { registrationId: id, status: 'SUCCEEDED' } })).toBe(1)
    // Nouvel essai après paiement : refusé.
    expect((await withKey(anon().post(`/api/registrations/${id}/payments`)).send({ provider: 'CIB', idempotencyKey: key() })).status).toBe(409)
    // Réinscription avec la même adresse : pas de doublon.
    const again = await C(`/api/public/events/${slug}/registrations`).send(p)
    expect(again.status).toBe(409)
    expect(again.body.error.code).toBe('ALREADY_REGISTERED')

    // Webhook rejoué (même transaction, signature valide) : accepté, sans effet.
    const raw = JSON.stringify({ transaction: ref3, status: 'SUCCEEDED', cardLast4: '4242', occurredAt: new Date().toISOString() })
    const replay = await anon().post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-R6-Signature', signWebhook(raw)).send(raw)
    expect(replay.status).toBe(200)
    expect(replay.body).toMatchObject({ received: true, duplicate: true })
    expect((await prisma.transaction.findUniqueOrThrow({ where: { reference: ref3 } })).webhookCount).toBe(2)
    expect(await prisma.document.count({ where: { registrationId: id, kind: 'RECEIPT' } })).toBe(1)
    // Signature falsifiée : refusée.
    const forged = await anon().post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-R6-Signature', 'a'.repeat(64)).send(raw)
    expect(forged.status).toBe(401)

    // IN-03 : reçu PDF avec montant, date, référence de transaction et QR de vérification.
    const pdf = await withKey(anon().get(`/api/registrations/${id}/receipt`)).buffer(true).parse(binaryParser as never)
    expect(pdf.status).toBe(200)
    expect(pdf.headers['content-type']).toBe('application/pdf')
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    const { receiptLines } = await import('../src/modules/registrations.js')
    const full = await prisma.registration.findUniqueOrThrow({ where: { id }, include: { event: { select: { id: true, slug: true, title: true, startDate: true, endDate: true, location: true, organizerId: true, laboratoryId: true, facultyId: true, departmentId: true, status: true } }, transactions: { orderBy: { createdAt: 'desc' } }, documents: true } })
    const lines = Object.fromEntries(receiptLines(full))
    expect(lines['Montant payé']).toMatch(/3\s?000 DA/)
    expect(lines['Référence de transaction']).toBe(ref3)
    expect(lines['Date du paiement']).not.toBe('—')

    // Vérification publique du reçu (sans e-mail).
    const v = await anon().get(`/api/public/documents/${r.receipt.verificationCode}`)
    expect(v.status).toBe(200)
    expect(v.body).toMatchObject({ valid: true, kind: 'RECEIPT', holder: `${p.firstName} ${p.lastName}`, amount: 3000, transaction: ref3 })
    expect(JSON.stringify(v.body)).not.toContain(p.email)
    expect((await anon().get('/api/public/documents/INCONNU12345')).status).toBe(404)
  })

  it('un participant connecté retrouve son inscription sans doublon', async () => {
    const student = await login(ACCOUNTS.student)
    const a = await student.post(`/api/public/events/${slug}/registrations`).send(person({ category: 'STUDENT', email: 'ignore@exemple.dz' }))
    expect(a.status).toBe(201)
    expect(a.body.registration.email).toBe(ACCOUNTS.student)
    const b = await student.post(`/api/public/events/${slug}/registrations`).send(person({ category: 'STUDENT' }))
    expect(b.status).toBe(200)
    expect(b.body.registration.id).toBe(a.body.registration.id)
    const mine = (await student.get('/api/registrations/mine')).body
    expect(mine.filter((r: { event: { slug: string } }) => r.event.slug === slug)).toHaveLength(1)
    // Un autre utilisateur ne peut pas lire cette inscription.
    expect((await (await login(ACCOUNTS.author)).get(`/api/registrations/${a.body.registration.id}`)).status).toBe(403)
  })

  it('liste des inscrits : organisateur et ATS oui, étudiant non ; export CSV protégé contre l’injection', async () => {
    await C(`/api/public/events/${slug}/registrations`).send(person({ lastName: '=HYPERLINK("x")' }))
    const list = await org.get(`/api/events/${eventId}/registrations`)
    expect(list.status).toBe(200)
    expect(list.body.stats.total).toBe(list.body.items.length)
    expect(list.body.stats.paid).toBe(1)
    expect(list.body.stats.revenue).toBe(3000)
    expect((await (await login(ACCOUNTS.ats)).get(`/api/events/${eventId}/registrations`)).status).toBe(200)
    expect((await (await login(ACCOUNTS.student)).get(`/api/events/${eventId}/registrations`)).status).toBe(403)
    expect((await (await login(ACCOUNTS.deanFs)).get(`/api/events/${eventId}/registrations`)).status).toBe(403)
    const csv = await org.get(`/api/events/${eventId}/registrations`).query({ format: 'csv' })
    expect(csv.headers['content-type']).toMatch(/text\/csv/)
    expect(csv.text).toContain('Référence;Nom;Prénom')
    expect(csv.text).toContain(`"'=HYPERLINK(""x"")"`)
  })

  it('le paiement concurrent de deux essais ne paie qu’une fois', async () => {
    const reg = await C(`/api/public/events/${slug}/registrations`).send(person())
    const id = reg.body.registration.id
    const k = reg.body.accessKey
    const open = () => anon().post(`/api/registrations/${id}/payments`).set('X-Registration-Key', k).set('X-R6-Client', 'test').send({ provider: 'CIB', idempotencyKey: key() })
    const a = (await open()).body.transaction.reference
    // Les deux transactions reçoivent un succès (webhooks simultanés).
    const send = (ref: string) => {
      const raw = JSON.stringify({ transaction: ref, status: 'SUCCEEDED', cardLast4: '4242', occurredAt: new Date().toISOString() })
      return anon().post('/api/payments/webhook').set('Content-Type', 'application/json').set('X-R6-Signature', signWebhook(raw)).send(raw)
    }
    const b = (await prisma.transaction.create({ data: { reference: `TX-RACE${Date.now()}`, idempotencyKey: key(), registrationId: id, provider: 'CIB', amount: 2000 } })).reference
    const [ra, rb] = await Promise.all([send(a), send(b)])
    expect([ra.body.status, rb.body.status].sort()).toEqual(['FAILED', 'SUCCEEDED'])
    expect(await prisma.transaction.count({ where: { registrationId: id, status: 'SUCCEEDED' } })).toBe(1)
  })
})

describe('M4 — données de démonstration', () => {
  it('CIIA : 30 inscriptions réparties sur les 3 catégories', async () => {
    const ev = await prisma.event.findFirstOrThrow({ where: { title: { contains: 'CIIA' } } })
    const rows = await prisma.registration.groupBy({ by: ['category'], where: { eventId: ev.id }, _count: true })
    expect(rows.reduce((s, r) => s + r._count, 0)).toBe(30)
    expect(rows).toHaveLength(3)
  })
})
