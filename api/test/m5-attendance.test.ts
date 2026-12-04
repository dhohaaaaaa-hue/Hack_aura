import { beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { algiersDay } from '../src/lib/format.js'
import { tokenFrom } from '../src/modules/attendance.js'
import { ACCOUNTS, anon, approvedEvent, binaryParser, inDays, login, type Agent } from './helpers.js'

const C = (p: string) => anon().post(p).set('X-R6-Client', 'test')
const pdf = (agent: Agent | ReturnType<typeof anon>, path: string, key?: string) => {
  const r = agent.get(path).buffer(true).parse(binaryParser as never)
  return key ? r.set('X-Registration-Key', key) : r
}

/** Inscription payée via la passerelle simulée, renvoie l'identifiant et la clé personnelle. */
async function paidRegistration(slug: string, email: string, category = 'ATTENDEE') {
  const reg = await C(`/api/public/events/${slug}/registrations`).send({ category, firstName: 'Omar', lastName: 'Benyahia', email, institution: 'Université de Sétif 1', consent: true })
  const id = reg.body.registration.id as string
  const key = reg.body.accessKey as string
  const tx = await C(`/api/registrations/${id}/payments`).set('X-Registration-Key', key).send({ provider: 'CIB', idempotencyKey: `k-${email}-${'x'.repeat(16)}` })
  await C(`/api/gateway/transactions/${tx.body.transaction.reference}/pay`).send({ cardNumber: '4242424242424242', expiry: '12/30', cvv: '123', holder: 'O B' })
  return { id, key }
}

describe('M5 — badges, contrôle à l’entrée, attestations (W3, IN-04, IN-05)', () => {
  let ev: Awaited<ReturnType<typeof approvedEvent>>
  let ats: Agent
  beforeAll(async () => {
    ev = await approvedEvent({ title: 'Journée d’étude de test du contrôle des badges', startDate: inDays(0), endDate: inDays(0) })
    ats = await login(ACCOUNTS.ats)
  })

  it('le badge n’est disponible qu’une fois l’inscription payée', async () => {
    const reg = await C(`/api/public/events/${ev.slug}/registrations`).send({ category: 'STUDENT', firstName: 'Ines', lastName: 'Sahraoui', email: 'i.sahraoui@exemple.dz', institution: 'UBMA', consent: true })
    const res = await pdf(anon(), `/api/registrations/${reg.body.registration.id}/badge`, reg.body.accessKey)
    expect(res.status).toBe(409)
  })

  it('W3 : badge PDF avec QR, scan ATS (paiement confirmé), double scan, attestation après l’événement vérifiable', async () => {
    const { id, key } = await paidRegistration(ev.slug, 'o.benyahia@exemple.dz')
    const badge = await pdf(anon(), `/api/registrations/${id}/badge`, key)
    expect(badge.status).toBe(200)
    expect((badge.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    const r = await prisma.registration.findUniqueOrThrow({ where: { id }, include: { documents: true } })
    expect(r.documents.map((d) => d.kind).sort()).toEqual(['BADGE', 'RECEIPT'])
    // Le QR Code contient l'URL de la page d'accueil de l'ATS ; l'API accepte l'URL ou le jeton.
    const url = `http://localhost:3000/espace/accueil?badge=${r.qrToken}`
    expect(tokenFrom(url)).toBe(r.qrToken)

    // Un étudiant ou un évaluateur ne peut pas scanner.
    expect((await (await login(ACCOUNTS.student)).post('/api/checkin').send({ token: url })).status).toBe(403)
    // Avant l'attestation : présence requise, événement terminé requis.
    expect((await pdf(anon(), `/api/registrations/${id}/certificate`, key)).status).toBe(409)

    const scan = await ats.post('/api/checkin').send({ token: url, eventId: ev.id })
    expect(scan.status).toBe(200)
    expect(scan.body).toMatchObject({ result: 'CHECKED_IN', participant: { name: 'Omar Benyahia', reference: r.reference } })
    expect(scan.body.participant.transaction).toMatch(/^TX-/)
    const again = await ats.post('/api/checkin').send({ token: r.qrToken })
    expect(again.body.result).toBe('ALREADY')
    expect(again.body.checkedInBy).toBe('Nadia Belaid')
    // Badge d'un autre événement : refusé.
    const other = await approvedEvent({ title: 'Autre journée pour test de badge', startDate: inDays(0), endDate: inDays(0) })
    expect((await ats.post('/api/checkin').send({ token: r.qrToken, eventId: other.id })).status).toBe(422)
    // Badge inconnu.
    expect((await ats.post('/api/checkin').send({ token: 'faux-jeton' })).status).toBe(404)

    // Toujours pas d'attestation le jour même : elle est délivrée après l'événement.
    expect((await pdf(anon(), `/api/registrations/${id}/certificate`, key)).status).toBe(409)
    expect((await ev.org.post(`/api/events/${ev.id}/certificates`)).status).toBe(422)
    // Le lendemain (on recule les dates de l'événement).
    await prisma.event.update({ where: { id: ev.id }, data: { startDate: new Date(`${inDays(-1)}T00:00:00Z`), endDate: new Date(`${inDays(-1)}T00:00:00Z`) } })
    expect((await (await login(ACCOUNTS.ats)).post(`/api/events/${ev.id}/certificates`)).status).toBe(403)
    const issue = await ev.org.post(`/api/events/${ev.id}/certificates`)
    expect(issue.body).toMatchObject({ issued: 1, present: 1 })
    expect((await ev.org.post(`/api/events/${ev.id}/certificates`)).body).toMatchObject({ issued: 0, alreadyIssued: 1 })
    const cert = await pdf(anon(), `/api/registrations/${id}/certificate`, key)
    expect(cert.status).toBe(200)
    expect(cert.headers['content-disposition']).toContain('attestation-')
    // Page publique de vérification.
    const code = (await prisma.document.findFirstOrThrow({ where: { registrationId: id, kind: 'CERTIFICATE' } })).verificationCode
    const v = await anon().get(`/api/public/documents/${code}`)
    expect(v.body).toMatchObject({ valid: true, kind: 'CERTIFICATE', holder: 'Omar Benyahia' })
    expect(v.body.attendedAt).toBeTruthy()
    // Les absents n'ont pas d'attestation.
    const absent = await paidRegistrationAfter(ev.id)
    expect((await pdf(anon(), `/api/registrations/${absent.id}/certificate`, absent.key)).status).toBe(409)
  })

  it('une inscription non payée est refusée à l’entrée', async () => {
    const live = await approvedEvent({ title: 'Journée d’étude de test des impayés', startDate: inDays(0), endDate: inDays(0) })
    const reg = await C(`/api/public/events/${live.slug}/registrations`).send({ category: 'ATTENDEE', firstName: 'Samir', lastName: 'Ouchene', email: 's.ouchene@exemple.dz', institution: 'UBMA', consent: true })
    const r = await prisma.registration.findUniqueOrThrow({ where: { id: reg.body.registration.id } })
    const scan = await ats.post('/api/checkin').send({ token: r.qrToken })
    expect(scan.body.result).toBe('UNPAID')
    expect((await prisma.registration.findUniqueOrThrow({ where: { id: r.id } })).checkedInAt).toBeNull()
  })

  it('le scan est refusé hors des dates de l’événement ; deux scans simultanés ne comptent qu’une présence', async () => {
    const later = await approvedEvent({ title: 'Journée d’étude future pour test', startDate: inDays(30), endDate: inDays(30) })
    const { id } = await paidRegistration(later.slug, 'f.future@exemple.dz')
    const r = await prisma.registration.findUniqueOrThrow({ where: { id } })
    expect((await ats.post('/api/checkin').send({ token: r.qrToken })).status).toBe(422)
    await prisma.event.update({ where: { id: later.id }, data: { startDate: new Date(`${algiersDay(new Date())}T00:00:00Z`), endDate: new Date(`${algiersDay(new Date())}T00:00:00Z`) } })
    const [a, b] = await Promise.all([ats.post('/api/checkin').send({ token: r.qrToken }), ats.post('/api/checkin').send({ token: r.qrToken })])
    expect([a.body.result, b.body.result].sort()).toEqual(['ALREADY', 'CHECKED_IN'])
  })
})

/** Inscription payée mais jamais pointée, créée directement en base pour un événement terminé. */
async function paidRegistrationAfter(eventId: string) {
  const { accessKeyFor } = await import('../src/modules/registrations.js')
  const { sha256 } = await import('../src/lib/auth.js')
  const reference = `INS-TEST-${Date.now()}`
  const key = accessKeyFor(reference)
  const r = await prisma.registration.create({ data: { reference, eventId, firstName: 'Absent', lastName: 'Test', email: `absent${Date.now()}@exemple.dz`, institution: 'X', category: 'ATTENDEE', amount: 1000, status: 'PAID', paidAt: new Date(), accessTokenHash: sha256(key), qrToken: `qr${Date.now()}` } })
  return { id: r.id, key }
}

describe('M5 — données de démonstration', () => {
  it('un événement aujourd’hui à contrôler et un événement passé avec attestations', async () => {
    const live = await prisma.event.findFirstOrThrow({ where: { slug: { startsWith: 'cybersecurite-' } }, include: { registrations: true } })
    expect(algiersDay(new Date()) >= live.startDate.toISOString().slice(0, 10)).toBe(true)
    expect(live.registrations).toHaveLength(10)
    const past = await prisma.event.findFirstOrThrow({ where: { slug: { startsWith: 'methodes-numeriques-' } }, include: { registrations: true } })
    expect(past.registrations.filter((r) => r.checkedInAt)).toHaveLength(6)
    const student = await login(ACCOUNTS.student)
    const mine = (await student.get('/api/registrations/mine')).body as Array<{ id: string; event: { slug: string }; certificateAvailable: boolean }>
    expect(mine.find((r) => r.event.slug === past.slug)?.certificateAvailable).toBe(true)
  })
})
