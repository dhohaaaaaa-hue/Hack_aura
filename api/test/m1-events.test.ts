import { beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { ACCOUNTS, anon, inDays, login, type Agent } from './helpers.js'

export const proposal = (over: Record<string, unknown> = {}) => ({
  type: 'STUDY_DAY',
  title: 'Journée d’étude sur l’IA générative à l’université',
  description: 'Une journée pour partager les usages, les risques et les bonnes pratiques de l’IA générative dans l’enseignement supérieur.',
  objectives: 'Partager des retours d’expérience ; proposer une charte d’usage.',
  resources: 'Amphithéâtre B (200 places), vidéoprojecteur, pause-café.',
  location: 'Amphithéâtre B, campus Sidi Amar',
  startDate: inDays(40),
  endDate: inDays(40),
  budgetEstimated: 350000,
  themes: ['IA et pédagogie', 'Éthique', 'Évaluation des apprentissages'],
  fees: { PRESENTER: 3000, ATTENDEE: 2000, STUDENT: 500 },
  ...over,
})

describe('M1 — EV-01 proposition', () => {
  let org: Agent
  beforeAll(async () => {
    org = await login(ACCOUNTS.organizer)
  })

  it('valide le formulaire côté serveur (messages par champ)', async () => {
    const res = await org.post('/api/events').send(proposal({ title: 'Court', endDate: inDays(30) }))
    expect(res.status).toBe(400)
    const paths = res.body.error.details.map((d: { path: string }) => d.path)
    expect(paths).toEqual(expect.arrayContaining(['title', 'endDate']))
  })

  it('l’enseignant (A2) enregistre un brouillon rattaché à son laboratoire', async () => {
    const res = await org.post('/api/events').send(proposal())
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('DRAFT')
    expect(res.body.laboratoryCode).toBe('LRI')
    expect(res.body.themes).toHaveLength(3)
    expect(res.body.fees.STUDENT).toBe(500)
    expect(res.body.permissions.edit).toBe(true)
  })

  it('étudiant (A1), ATS (A3), doyen et externe ne peuvent pas proposer', async () => {
    for (const email of [ACCOUNTS.student, ACCOUNTS.ats, ACCOUNTS.dean, ACCOUNTS.author]) {
      expect((await (await login(email)).post('/api/events').send(proposal())).status).toBe(403)
    }
  })

  it('le brouillon n’est visible ni du doyen ni d’un étudiant', async () => {
    const id = (await org.post('/api/events').send(proposal())).body.id
    expect((await (await login(ACCOUNTS.student)).get(`/api/events/${id}`)).status).toBe(403)
    const deanList = (await (await login(ACCOUNTS.dean)).get('/api/events')).body as Array<{ id: string }>
    expect(deanList.find((e) => e.id === id)).toBeUndefined()
  })
})

describe('M1 — EV-02 circuit N2 puis N3 (W1)', () => {
  let org: Agent, dean: Agent, otherDean: Agent, rectorate: Agent
  let id = ''
  beforeAll(async () => {
    ;[org, dean, otherDean, rectorate] = await Promise.all([login(ACCOUNTS.labDirector), login(ACCOUNTS.dean), login(ACCOUNTS.deanFs), login(ACCOUNTS.rectorate)])
    id = (await org.post('/api/events').send(proposal({ title: 'Journée d’étude du circuit de validation' }))).body.id
  })

  it('le directeur de laboratoire (N4) soumet : accusé de réception horodaté, doyen notifié', async () => {
    const res = await org.post(`/api/events/${id}/submit`)
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('PENDING_N2')
    expect(res.body.acknowledgment.receivedAt).toBeTruthy()
    expect(res.body.permissions.edit).toBe(false)
    const dean = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.dean } })
    expect(await prisma.notification.count({ where: { userId: dean.id, subject: { contains: 'circuit de validation' } } })).toBe(1)
    expect((await org.post(`/api/events/${id}/submit`)).status).toBe(409)
  })

  it('ni le doyen d’une autre faculté ni le rectorat ne décident à l’étape N2', async () => {
    expect((await otherDean.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Très bon projet.', scientificValue: 5 })).status).toBe(403)
    expect((await rectorate.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Très bon projet.', budgetAllocated: 1 })).status).toBe(403)
  })

  it('un refus exige un avis motivé et renvoie le dossier à l’organisateur avec le motif', async () => {
    expect((await dean.post(`/api/events/${id}/validations`).send({ decision: 'REJECTED', opinion: 'Non.' })).status).toBe(400)
    const reason = 'Le programme manque d’intervenants extérieurs ; merci de le compléter.'
    const res = await dean.post(`/api/events/${id}/validations`).send({ decision: 'REJECTED', opinion: reason })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('REJECTED')
    const seen = (await org.get(`/api/events/${id}`)).body
    expect(seen.rejectionReason).toBe(reason)
    expect(seen.permissions.edit).toBe(true)
    expect(seen.timeline.validations[0]).toMatchObject({ level: 'N2', decision: 'REJECTED', opinion: reason })
    const organizer = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.labDirector } })
    expect(await prisma.notification.count({ where: { userId: organizer.id, subject: { startsWith: 'Proposition refusée' } } })).toBe(1)
  })

  it('après correction, le dossier repart chez le doyen qui émet un avis favorable', async () => {
    expect((await org.put(`/api/events/${id}`).send(proposal({ title: 'Journée d’étude du circuit de validation', objectives: 'Objectifs complétés avec deux intervenants extérieurs.' }))).status).toBe(200)
    expect((await org.post(`/api/events/${id}/submit`)).body.status).toBe('PENDING_N2')
    expect((await dean.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Intérêt scientifique avéré.' })).status).toBe(400) // intérêt scientifique noté
    const res = await dean.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Intérêt scientifique avéré.', scientificValue: 4, resourcesNote: 'Amphithéâtre B réservé.' })
    expect(res.body.status).toBe('PENDING_N3')
    expect(res.body.rejectionReason).toBeNull()
  })

  it('le rectorat (N3) alloue le budget ; le code budgétaire est généré ; timeline horodatée', async () => {
    expect((await dean.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Encore moi.', scientificValue: 5 })).status).toBe(403)
    expect((await rectorate.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Budget accordé partiellement.' })).status).toBe(400)
    const res = await rectorate.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Budget accordé partiellement.', budgetAllocated: 300000 })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('APPROVED')
    expect(res.body.budgetAllocated).toBe(300000)
    expect(res.body.budgetCode).toMatch(/^R6-\d{4}-[A-Z]{2,4}-[A-Z0-9]{4}$/)
    expect(res.body.timeline.publishedAt).toBeTruthy()
    const v = res.body.timeline.validations
    expect(v.map((x: { level: string; decision: string }) => `${x.level}:${x.decision}`)).toEqual(['N2:REJECTED', 'N2:APPROVED', 'N3:APPROVED'])
    for (const x of v) expect(x.at && x.actor).toBeTruthy()
    const logs = await prisma.activityLog.findMany({ where: { entity: 'event', entityId: id }, orderBy: { createdAt: 'asc' } })
    expect(logs.map((l) => l.action)).toEqual(expect.arrayContaining(['event.created', 'event.submitted', 'event.n2.rejected', 'event.n2.approved', 'event.n3.approved']))
    expect((await rectorate.post(`/api/events/${id}/validations`).send({ decision: 'APPROVED', opinion: 'Deux fois ?', budgetAllocated: 1 })).status).toBe(409)
  })

  it('le département (N1) consulte les dossiers de son département, en lecture seule', async () => {
    const n1 = await login(ACCOUNTS.department)
    const res = await n1.get(`/api/events/${id}`)
    expect(res.status).toBe(200)
    expect(res.body.permissions.manage).toBe(false)
    expect((await n1.post(`/api/events/${id}/validations`).send({ decision: 'REJECTED', opinion: 'Je ne suis que N1.' })).status).toBe(409)
  })
})

describe('M1 — EV-03 comité scientifique', () => {
  let org: Agent
  let id = ''
  beforeAll(async () => {
    org = await login(ACCOUNTS.organizer)
    id = (await org.post('/api/events').send(proposal({ title: 'Workshop de test du comité scientifique', type: 'WORKSHOP' }))).body.id
  })

  it('membres internes et externes, un seul président', async () => {
    expect((await org.post(`/api/events/${id}/committee`).send({ email: ACCOUNTS.president, role: 'PRESIDENT' })).status).toBe(201)
    expect((await org.post(`/api/events/${id}/committee`).send({ email: ACCOUNTS.evaluator, role: 'PRESIDENT' })).status).toBe(409)
    const res = await org.post(`/api/events/${id}/committee`).send({ email: ACCOUNTS.externalLyon, role: 'EVALUATOR' })
    expect(res.status).toBe(201)
    const byName = Object.fromEntries(res.body.committee.map((m: { name: string; isExternal: boolean; role: string }) => [m.name, m]))
    expect(byName['Karima Benmerzoug']).toMatchObject({ role: 'PRESIDENT', isExternal: false })
    expect(byName['Sophie Laurent']).toMatchObject({ role: 'EVALUATOR', isExternal: true })
    expect((await (await login(ACCOUNTS.student)).post(`/api/events/${id}/committee`).send({ email: ACCOUNTS.evaluator, role: 'EVALUATOR' })).status).toBe(403)
  })

  it('un membre externe inconnu reçoit une invitation et accède à son espace', async () => {
    const email = `invite.${Date.now()}@univ-tunis.tn`
    expect((await org.post(`/api/events/${id}/committee`).send({ email, role: 'EVALUATOR' })).status).toBe(400)
    const res = await org.post(`/api/events/${id}/committee`).send({ email, role: 'EVALUATOR', firstName: 'Mehdi', lastName: 'Trabelsi', institution: 'Université de Tunis' })
    expect(res.status).toBe(201)
    expect(res.body.invitationUrl).toMatch(/\/invitation\?token=/)
    const user = await prisma.user.findUniqueOrThrow({ where: { email } })
    expect(await prisma.notification.count({ where: { userId: user.id, subject: { startsWith: 'Invitation au comité' } } })).toBe(1)

    const token = new URL(res.body.invitationUrl).searchParams.get('token')
    const accepted = await anon().post('/api/auth/invitations/accept').set('X-R6-Client', 't').send({ token, password: 'MotDePasse2026' })
    expect(accepted.status).toBe(200)
    expect(accepted.body.eventRoles).toEqual([{ eventId: id, role: 'EVALUATOR' }])
    expect((await anon().post('/api/auth/invitations/accept').set('X-R6-Client', 't').send({ token, password: 'MotDePasse2026' })).status).toBe(400)
    const agent = await login(email).catch(() => null)
    expect(agent).toBeNull() // mot de passe différent de celui de démo
  })
})
