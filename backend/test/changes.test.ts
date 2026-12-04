/**
 * Évolutions : connexion par matricule, profil lu en base, laboratoire « Autre », tarif négocié,
 * badge unique et idempotent, attestation seulement après la fin de la manifestation.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { zonedTimeToUtc } from '../src/common/event-time.js'
import { priceLine, resolvePrice } from '../src/common/pricing.js'
import { prisma } from '../src/common/prisma.js'
import { ACCOUNTS, anon, endEventNow, inDays, login, PASSWORD } from './helpers.js'

type Agent = Awaited<ReturnType<typeof login>>

const pdfParser = (res: NodeJS.ReadableStream & { on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}
const pageCount = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length

let seq = 0
/** Crée une manifestation validée (doyen puis Rectorat) pour l'organisatrice, avec tarifs négociables. */
async function approvedEvent(organizer: Agent, extra: Record<string, unknown> = {}) {
  seq++
  const stamp = `${Date.now().toString(36)}${seq}`
  const created = await organizer.post('/api/events').send({
    title: `Journée d’étude de test des évolutions ${stamp}`,
    type: 'Journée d’étude',
    description: 'Manifestation créée par les tests automatisés pour vérifier les évolutions de la plateforme R6.',
    objectives: ['Vérifier les règles côté serveur.'],
    themes: ['Tests'],
    responsible: 'Dr. Amina Bouzid',
    startDate: inDays(40),
    endDate: inDays(41),
    location: 'Salle de test',
    budget: 10000,
    fees: { communicant: 1700, auditeur: 1500, etudiant: 500, personnel: 1000 },
    feeBounds: { auditeur: { min: 1000, max: 2000 } },
    ...extra,
  })
  expect(created.status).toBe(201)
  const id = created.body.id as string
  expect((await organizer.post(`/api/events/${id}/submit`)).status).toBe(200)
  const dean = await login(ACCOUNTS.dean)
  expect((await dean.post(`/api/events/${id}/validations`).send({ decision: 'valider', comment: 'OK' })).status).toBe(200)
  const rect = await login(ACCOUNTS.rectorate)
  const n3 = await rect.post(`/api/events/${id}/validations`).send({ decision: 'valider', budgetAllocated: 10000, budgetCode: `BUD-T-${stamp}`.toUpperCase(), comment: 'OK' })
  expect(n3.status).toBe(200)
  return n3.body as { id: string; slug: string; laboratory: string }
}

async function guestRegistration(eventId: string, email: string, body: Record<string, unknown> = {}) {
  const res = await anon()
    .post(`/api/events/${eventId}/registrations`)
    .send({ firstName: 'Test', lastName: 'Participant', email, institution: 'Université de test', category: 'auditeur', ...body })
  return res
}

describe('1 & 9. Connexion par matricule ou e-mail, profil lu en base', () => {
  it('un étudiant se connecte avec son matricule ; le rôle vient de la base', async () => {
    const res = await anon().post('/api/auth/login').send({ identifier: ACCOUNTS.participant, password: PASSWORD, role: 'rectorat' })
    expect(res.status).toBe(200)
    expect(res.body.user.accountRole).toBe('STUDENT')
    expect(res.body.user.matricule).toBe('202300471826')
    expect(res.body.user.role).toBe('participant') // le rôle « rectorat » envoyé par le client est ignoré
    expect(res.body.user.name).toMatch(/Yacine Merabet/)
  })

  it('un étudiant ne peut pas se connecter avec son e-mail', async () => {
    const res = await anon().post('/api/auth/login').send({ identifier: 'y.merabet@univ-annaba.dz', password: PASSWORD })
    expect(res.status).toBe(401)
    expect(res.body.error.message).toBe('Les étudiants se connectent avec leur matricule.')
  })

  it('un matricule mal formé est refusé avec un message clair', async () => {
    const short = await anon().post('/api/auth/login').send({ identifier: '20230047182', password: PASSWORD })
    expect(short.status).toBe(400)
    expect(short.body.error.message).toMatch(/12 chiffres/)
    const letters = await anon().post('/api/auth/login').send({ identifier: '2023ABCD1234', password: PASSWORD })
    expect(letters.status).toBe(400)
    const year = await anon().post('/api/auth/login').send({ identifier: '000012345678', password: PASSWORD })
    expect(year.status).toBe(400)
    expect(year.body.error.message).toMatch(/année/)
  })

  it('un matricule inconnu est refusé', async () => {
    const res = await anon().post('/api/auth/login').send({ identifier: '202599999999', password: PASSWORD })
    expect(res.status).toBe(401)
    expect(res.body.error.message).toBe('Matricule ou mot de passe incorrect.')
  })

  it('le personnel se connecte par e-mail et retrouve son espace', async () => {
    const cases: Array<[string, string, string]> = [
      [ACCOUNTS.dean, 'DEAN_N2', 'doyen'],
      [ACCOUNTS.rectorate, 'RECTORAT_N3', 'rectorat'],
      [ACCOUNTS.deptHead, 'DEPARTMENT_N1', 'chef_departement'],
      [ACCOUNTS.labDirector, 'LAB_DIRECTOR', 'directeur_labo'],
      [ACCOUNTS.organizer, 'TEACHER', 'organisateur'],
      [ACCOUNTS.ats, 'ATS', 'agent_ats'],
      [ACCOUNTS.author, 'EXTERNAL', 'auteur'],
    ]
    for (const [email, account, role] of cases) {
      const res = await anon().post('/api/auth/login').send({ identifier: email, password: PASSWORD })
      expect(res.status, email).toBe(200)
      expect(res.body.user.accountRole).toBe(account)
      expect(res.body.user.role).toBe(role)
    }
  })

  it('les rôles par manifestation (évaluateur) s’ajoutent au rôle en base', async () => {
    const res = await anon().post('/api/auth/login').send({ identifier: ACCOUNTS.laurent, password: PASSWORD })
    expect(res.body.user.accountRole).toBe('EXTERNAL')
    expect(res.body.user.roles).toContain('evaluateur')
  })

  it('la base impose : format du matricule selon le profil, e-mail pour le personnel', async () => {
    const base = { passwordHash: 'x', firstName: 'A', lastName: 'B' }
    // Étudiant : année + 8 chiffres
    await expect(prisma.user.create({ data: { ...base, role: 'STUDENT', matricule: 'ENS12345678' } })).rejects.toThrow()
    await expect(prisma.user.create({ data: { ...base, role: 'STUDENT', matricule: '2024123' } })).rejects.toThrow()
    await expect(prisma.user.create({ data: { ...base, role: 'STUDENT', matricule: '302412345678' } })).rejects.toThrow()
    // Personnel : préfixe + 8 chiffres, e-mail obligatoire
    await expect(prisma.user.create({ data: { ...base, role: 'TEACHER', matricule: '202412345678', email: 'x1@univ.dz' } })).rejects.toThrow()
    await expect(prisma.user.create({ data: { ...base, role: 'TEACHER', matricule: 'ENS99999998' } })).rejects.toThrow()
    // Unicité
    const taken = (await prisma.user.findFirstOrThrow({ where: { role: 'TEACHER' } })).matricule
    await expect(prisma.user.create({ data: { ...base, role: 'TEACHER', matricule: taken, email: 'x2@univ.dz' } })).rejects.toThrow()
    // Cas valides
    const ok = await prisma.user.create({ data: { ...base, role: 'TEACHER', matricule: 'ENS99999997', email: 'x3@univ.dz' } })
    await prisma.user.delete({ where: { id: ok.id } })
  })

  it('le jeu de démonstration contient des étudiants avec matricule', async () => {
    const students = await prisma.user.findMany({ where: { role: 'STUDENT' } })
    expect(students.length).toBeGreaterThanOrEqual(20)
    for (const s of students) expect(s.matricule).toMatch(/^(19|20)\d{2}\d{8}$/)
  })
})

describe('2. Laboratoire organisateur « Autre »', () => {
  let organizer: Agent
  beforeAll(async () => {
    organizer = await login(ACCOUNTS.organizer)
  })

  it('le texte libre est obligatoire quand « Autre » est choisi', async () => {
    const res = await organizer.post('/api/events').send({
      title: 'Journée sans laboratoire précisé',
      type: 'Journée d’étude',
      description: 'Description suffisamment longue pour passer la validation du formulaire.',
      objectives: ['Objectif'],
      themes: ['Thème'],
      responsible: 'Dr. Amina Bouzid',
      startDate: inDays(10),
      endDate: inDays(10),
      location: 'Salle',
      budget: 1000,
      laboratoryOther: '  ',
    })
    expect(res.status).toBe(400)
    expect(JSON.stringify(res.body)).toMatch(/Précisez le laboratoire organisateur/)
  })

  it('la valeur saisie est enregistrée et affichée partout (brouillon, validation, page publique)', async () => {
    const ev = await approvedEvent(organizer, { laboratoryOther: 'Laboratoire de Mathématiques Appliquées (LMA)' })
    expect(ev.laboratory).toBe('Laboratoire de Mathématiques Appliquées (LMA)')
    const row = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })
    expect(row.laboratoryId).toBeNull()
    expect(row.laboratoryOther).toBe('Laboratoire de Mathématiques Appliquées (LMA)')
    const pub = await anon().get(`/api/public/events/${ev.slug}`)
    expect(pub.body.laboratory).toBe('Laboratoire de Mathématiques Appliquées (LMA)')
  })
})

describe('3 & 6. Tarif négocié (pas de 10 DA, bornes par catégorie)', () => {
  let ev: { id: string }
  beforeAll(async () => {
    ev = await approvedEvent(await login(ACCOUNTS.organizer))
  })

  it('refuse un tarif qui n’est pas un multiple de 10', async () => {
    const res = await guestRegistration(ev.id, 'neg.step@test.dz', { negotiatedPrice: 1305 })
    expect(res.status).toBe(422)
    expect(res.body.error.message).toMatch(/multiple de 10/)
  })

  it('refuse un tarif hors bornes', async () => {
    expect((await guestRegistration(ev.id, 'neg.low@test.dz', { negotiatedPrice: 990 })).status).toBe(422)
    expect((await guestRegistration(ev.id, 'neg.high@test.dz', { negotiatedPrice: 2010 })).status).toBe(422)
    // Catégorie à tarif fixe : aucune négociation
    expect((await guestRegistration(ev.id, 'neg.fixed@test.dz', { category: 'communicant', negotiatedPrice: 1600 })).status).toBe(422)
  })

  it('enregistre tarif de base, tarif négocié et écart ; le montant envoyé par le client est ignoré', async () => {
    const res = await guestRegistration(ev.id, 'neg.ok@test.dz', { negotiatedPrice: 1300, amount: 1, basePrice: 1 })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ basePrice: 1500, negotiatedPrice: 1300, priceDelta: -200, amount: 1300 })
    const pay = await anon()
      .post(`/api/registrations/${res.body.reference}/payments`)
      .set('X-Registration-Token', res.body.accessToken)
      .send({ provider: 'CIB', idempotencyKey: 'negotiated-ok-1', cardNumber: '4242 4242 4242 4242' })
    expect(pay.body.transaction.amount).toBe(1300)
    const payment = await prisma.payment.findFirstOrThrow({ where: { registration: { reference: res.body.reference } } })
    expect(Number(payment.amount)).toBe(1300)
  })

  it('formate la ligne de tarif avec l’écart signé', () => {
    expect(priceLine(1500, -200)).toBe('Tarif : 1 500 DA (−200)')
    expect(priceLine(1600, 100)).toBe('Tarif : 1 600 DA (+100)')
    expect(priceLine(1500, 0)).toBe('Tarif : 1 500 DA')
    expect(resolvePrice({ amount: 1500, minAmount: 1000, maxAmount: 2000 }, 1990)).toMatchObject({ priceDelta: 490 })
  })

  it('refuse des bornes incohérentes à la création', async () => {
    const organizer = await login(ACCOUNTS.organizer)
    const res = await organizer.post('/api/events').send({
      title: 'Journée aux bornes incohérentes',
      type: 'Journée d’étude',
      description: 'Description suffisamment longue pour passer la validation du formulaire.',
      objectives: ['Objectif'],
      themes: ['Thème'],
      responsible: 'Dr. Amina Bouzid',
      startDate: inDays(10),
      endDate: inDays(10),
      location: 'Salle',
      budget: 1000,
      fees: { auditeur: 1500 },
      feeBounds: { auditeur: { min: 1505, max: 2000 } },
    })
    expect(res.status).toBe(422)
  })
})

describe('5. Un seul badge par inscription', () => {
  let ev: { id: string }
  beforeAll(async () => {
    ev = await approvedEvent(await login(ACCOUNTS.organizer))
  })

  it('nouvel essai de paiement après un refus : un seul badge', async () => {
    const created = await guestRegistration(ev.id, 'badge.retry@test.dz')
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const reg = created.body
    const pay = (key: string, card: string) =>
      anon().post(`/api/registrations/${reg.reference}/payments`).set('X-Registration-Token', reg.accessToken).send({ provider: 'CIB', idempotencyKey: key, cardNumber: card })
    const first = await pay('retry-attempt-1', '4000 0000 0000 0002')
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    expect(first.body.transaction.status).toBe('failed')
    expect((await pay('retry-attempt-2', '4242 4242 4242 4242')).body.transaction.status).toBe('succeeded')
    expect((await pay('retry-attempt-2', '4242 4242 4242 4242')).body.replayed).toBe(true)
    expect(await prisma.generatedDocument.count({ where: { kind: 'BADGE', registration: { reference: reg.reference } } })).toBe(1)
  })

  it('double clic (paiements et téléchargements simultanés) : un seul badge, un PDF d’une page', async () => {
    const reg = (await guestRegistration(ev.id, 'badge.double@test.dz')).body
    const results = await Promise.all(
      ['double-click-a', 'double-click-b', 'double-click-c'].map((key) =>
        anon().post(`/api/registrations/${reg.reference}/payments`).set('X-Registration-Token', reg.accessToken).send({ provider: 'CIB', idempotencyKey: key, cardNumber: '4242 4242 4242 4242' }),
      ),
    )
    const succeeded = results.filter((r) => r.status === 200 && r.body.transaction.status === 'succeeded')
    expect(succeeded).toHaveLength(1)
    const badges = await Promise.all(
      Array.from({ length: 4 }, () => anon().get(`/api/registrations/${reg.reference}/badge?token=${reg.accessToken}`).buffer(true).parse(pdfParser as never)),
    )
    for (const b of badges) {
      expect(b.status).toBe(200)
      expect(pageCount(b.body as Buffer)).toBe(1)
    }
    expect(await prisma.generatedDocument.count({ where: { kind: 'BADGE', registration: { reference: reg.reference } } })).toBe(1)
    expect(await prisma.payment.count({ where: { registration: { reference: reg.reference } } })).toBe(1)
  })
})

describe('7. Attestation seulement après la fin, pour les présents', () => {
  let ev: { id: string }
  let present: { reference: string; accessToken: string; qrCode: string }
  let absent: { reference: string; accessToken: string }
  let ats: Agent

  beforeAll(async () => {
    ev = await approvedEvent(await login(ACCOUNTS.organizer))
    ats = await login(ACCOUNTS.ats)
    for (const email of ['cert.present@test.dz', 'cert.absent@test.dz']) {
      const r = (await guestRegistration(ev.id, email)).body
      await anon().post(`/api/registrations/${r.reference}/payments`).set('X-Registration-Token', r.accessToken).send({ provider: 'CIB', idempotencyKey: `cert-${email}`, cardNumber: '4242 4242 4242 4242' })
      if (email.startsWith('cert.present')) present = r
      else absent = r
    }
    expect((await ats.post('/api/attendance/scan').send({ code: `R6B:${present.qrCode}` })).body.result).toBe('OK')
  })

  it('avant la fin : 403 « Disponible après la fin de l’événement », aucun PDF ni document', async () => {
    const res = await anon().get(`/api/registrations/${present.reference}/certificate?token=${present.accessToken}`)
    expect(res.status).toBe(403)
    expect(res.headers['content-type']).toMatch(/json/)
    expect(res.body.error.message).toBe('Disponible après la fin de l’événement')
    const reg = await anon().get(`/api/registrations/${present.reference}?token=${present.accessToken}`)
    expect(reg.body.certificate).toMatchObject({ available: false, eventEnded: false })
    expect(await prisma.generatedDocument.count({ where: { kind: 'CERTIFICATE', eventId: ev.id } })).toBe(0)
  })

  it('après la fin : le participant présent télécharge son attestation, vérifiable publiquement', async () => {
    await endEventNow(ev.id)
    const reg = await anon().get(`/api/registrations/${present.reference}?token=${present.accessToken}`)
    expect(reg.body.certificate).toMatchObject({ available: true, eventEnded: true })
    const res = await anon().get(`/api/registrations/${present.reference}/certificate?token=${present.accessToken}`).buffer(true).parse(pdfParser as never)
    expect(res.status).toBe(200)
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    const doc = await prisma.generatedDocument.findFirstOrThrow({ where: { kind: 'CERTIFICATE', registration: { reference: present.reference } } })
    const verify = await anon().get(`/api/public/verify/${doc.verificationCode}`)
    expect(verify.body.valid).toBe(true)
  })

  it('après la fin : un inscrit absent n’a pas d’attestation', async () => {
    const res = await anon().get(`/api/registrations/${absent.reference}/certificate?token=${absent.accessToken}`)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('NOT_PRESENT')
  })

  it('la fin est calculée dans le fuseau de la manifestation', () => {
    expect(zonedTimeToUtc('2027-03-17', '18:00', 'Africa/Algiers').toISOString()).toBe('2027-03-17T17:00:00.000Z')
    expect(zonedTimeToUtc('2027-07-01', '18:00', 'Europe/Paris').toISOString()).toBe('2027-07-01T16:00:00.000Z')
  })
})
