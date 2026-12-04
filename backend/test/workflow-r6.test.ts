/**
 * Évolutions « comptes, manifestations et circuit de validation » :
 * - 12 profils (un compte chacun) + le service des manifestations, matricules uniques ;
 * - règle d'un mois entre la soumission et le début de la manifestation (serveur) ;
 * - circuit : soumission → doyen (Rectorat et service des manifestations informés, sans décision) → Rectorat → publication ;
 * - notifications stockées (destinataire, manifestation, titre, message, date, lu/non lu, type) ;
 * - fiche de proposition PDF ;
 * - liste des inscrits : présence cochée par l'organisateur, attestations pour les seuls présents.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import type { Agent } from 'supertest'
import { prisma } from '../src/common/prisma.js'
import { canSubmitBefore, latestSubmissionDate } from '../src/common/event-time.js'
import { STAFF_MATRICULE_RE, STUDENT_MATRICULE_RE } from '../src/common/matricule.js'
import { ACCOUNTS, anon, endEventNow, inDays, login } from './helpers.js'

const binary = (res: NodeJS.ReadableStream & { on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

/** Un compte par profil demandé (le profil est lu en base, jamais fourni par le client). */
const PERSONAS: Array<[string, string, string]> = [
  ['Organisateur', ACCOUNTS.organizer, 'organisateur'],
  ['Directeur de laboratoire', ACCOUNTS.labDirector, 'directeur_labo'],
  ['Chef de département', ACCOUNTS.deptHead, 'chef_departement'],
  ['Doyen', ACCOUNTS.dean, 'doyen'],
  ['Président du rectorat', ACCOUNTS.rectorate, 'rectorat'],
  ['Président scientifique', ACCOUNTS.president, 'president_comite'],
  ['Évaluateur', ACCOUNTS.evaluator, 'evaluateur'],
  ['Évaluatrice externe', ACCOUNTS.laurent, 'evaluateur'],
  ['Auteur externe', ACCOUNTS.author, 'auteur'],
  ['Étudiant', ACCOUNTS.participant, 'participant'],
  ['Agent ATS', ACCOUNTS.ats, 'agent_ats'],
  ['Administrateur', 'admin@univ-annaba.dz', 'admin'],
  ['Service des manifestations', 'service.manifestations@univ-annaba.dz', 'service_manifestations'],
]

const proposal = (extra: Record<string, unknown> = {}) => ({
  title: `Colloque de test du circuit de validation ${Date.now().toString(36)}`,
  type: 'Conférence nationale',
  description: 'Manifestation créée par les tests automatisés pour vérifier le circuit doyen → Rectorat.',
  objectives: ['Vérifier le circuit de validation.'],
  themes: ['Tests automatisés'],
  responsible: 'Dr. Amina Bouzid',
  startDate: inDays(60),
  endDate: inDays(61),
  location: 'Auditorium de test',
  budget: 0,
  budgetLines: [
    { category: 'Restauration', label: 'Pauses café (2 jours)', amount: 45000 },
    { category: 'Impression et communication', label: 'Affiches et programmes', amount: 12500 },
  ],
  fees: { communicant: 2000, auditeur: 1500, etudiant: 500, personnel: 1000 },
  ...extra,
})

describe('Comptes : 12 profils, matricules uniques', () => {
  it.each(PERSONAS)('%s se connecte avec son propre compte et obtient son espace', async (_label, id, uiRole) => {
    const agent = await login(id)
    const me = await agent.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.user.roles).toContain(uiRole)
    expect(me.body.user.matricule).toBeTruthy()
  })

  it('tous les comptes ont un matricule unique et au bon format', async () => {
    const users = await prisma.user.findMany({ select: { role: true, matricule: true } })
    expect(users.length).toBeGreaterThan(30)
    expect(new Set(users.map((u) => u.matricule)).size).toBe(users.length)
    for (const u of users) {
      if (u.role === 'STUDENT') expect(u.matricule).toMatch(STUDENT_MATRICULE_RE)
      else expect(u.matricule).toMatch(STAFF_MATRICULE_RE)
    }
  })

  it('le personnel peut aussi se connecter avec son matricule', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.dean } })
    const agent = await login(u.matricule.toLowerCase())
    expect((await agent.get('/api/auth/me')).body.user.email).toBe(ACCOUNTS.dean)
  })
})

describe('Règle d’un mois avant le début', () => {
  it('calcule la date limite au mois calendaire (fin de mois incluse)', () => {
    expect(latestSubmissionDate('2027-02-10')).toBe('2027-01-10')
    expect(latestSubmissionDate('2027-03-31')).toBe('2027-02-28')
    expect(canSubmitBefore('2027-02-10', '2027-01-10')).toBe(true)
    expect(canSubmitBefore('2027-02-10', '2027-01-11')).toBe(false)
  })

  it('refuse côté serveur une soumission tardive, avec un message en français', async () => {
    const organizer = await login(ACCOUNTS.organizer)
    const direct = await organizer.post('/api/events').send(proposal({ startDate: inDays(20), endDate: inDays(20), submit: true }))
    expect(direct.status).toBe(422)
    expect(JSON.stringify(direct.body)).toMatch(/SUBMISSION_TOO_LATE/)
    expect(JSON.stringify(direct.body)).toMatch(/au moins un mois avant le début/)

    const draft = await organizer.post('/api/events').send(proposal({ startDate: inDays(20), endDate: inDays(20) }))
    expect(draft.status).toBe(201)
    expect(draft.body.status).toBe('brouillon')
    const late = await organizer.post(`/api/events/${draft.body.id}/submit`)
    expect(late.status).toBe(422)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: draft.body.id } })).status).toBe('DRAFT')
  })
})

describe('Circuit : soumission → doyen → Rectorat → publication', () => {
  let organizer: Agent
  let eventId: string
  let slug: string
  const since = new Date()

  beforeAll(async () => {
    organizer = await login(ACCOUNTS.organizer)
  })

  it('la soumission enregistre la date, le budget détaillé et notifie doyen, Rectorat et service des manifestations', async () => {
    const res = await organizer.post('/api/events').send(proposal({ submit: true }))
    expect(res.status).toBe(201)
    eventId = res.body.id
    slug = res.body.slug
    expect(res.body.status).toBe('attente_n2')
    expect(res.body.submittedAt).toBeTruthy()
    expect(res.body.budget).toBe(57500)
    expect(res.body.budgetLines).toHaveLength(2)

    const notifs = await prisma.notification.findMany({ where: { eventId, createdAt: { gte: since } }, include: { user: true } })
    const to = (email: string) => notifs.filter((n) => n.user?.email === email)
    expect(to(ACCOUNTS.dean).map((n) => n.type)).toContain('event.submitted')
    expect(to(ACCOUNTS.rectorate).map((n) => n.type)).toContain('event.submitted.info')
    expect(to('service.manifestations@univ-annaba.dz').map((n) => n.type)).toContain('event.submitted.info')
    // Champs exigés : destinataire, manifestation, titre, message, date, lu/non lu, type
    for (const n of notifs) {
      expect(n.userId ?? n.email).toBeTruthy()
      expect(n.eventId).toBe(eventId)
      expect(n.title.length).toBeGreaterThan(3)
      expect(n.body.length).toBeGreaterThan(3)
      expect(n.createdAt).toBeInstanceOf(Date)
      expect(n.readAt).toBeNull()
    }
    // L'API des notifications renvoie la manifestation concernée
    const api = await (await login(ACCOUNTS.dean)).get('/api/notifications')
    expect(api.body.items.find((i: { event?: { id: string } }) => i.event?.id === eventId)).toBeTruthy()
  })

  it('Rectorat et service des manifestations consultent le dossier sans pouvoir décider à ce stade', async () => {
    for (const who of [ACCOUNTS.rectorate, 'service.manifestations@univ-annaba.dz']) {
      const agent = await login(who)
      const view = await agent.get(`/api/events/${eventId}`)
      expect(view.status, who).toBe(200)
      expect(view.body.permissions.canDecideN2).toBe(false)
      const decide = await agent.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', comment: 'Tentative hors étape.' })
      expect(decide.status, who).toBe(403)
    }
    expect((await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).status).toBe('PENDING_N2')
  })

  it('fiche de proposition PDF : organisateur, doyen, Rectorat et service — pas un évaluateur ni un auteur', async () => {
    for (const who of [ACCOUNTS.organizer, ACCOUNTS.dean, ACCOUNTS.rectorate, 'service.manifestations@univ-annaba.dz']) {
      const r = await (await login(who)).get(`/api/events/${eventId}/proposal.pdf`).buffer(true).parse(binary as never)
      expect(r.status, who).toBe(200)
      expect(r.headers['content-type']).toContain('application/pdf')
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    }
    for (const who of [ACCOUNTS.laurent, ACCOUNTS.author, ACCOUNTS.participant]) {
      expect((await (await login(who)).get(`/api/events/${eventId}/proposal.pdf`)).status, who).toBe(403)
    }
  })

  it('le doyen valide : la proposition passe en attente du Rectorat, qui est notifié', async () => {
    const dean = await login(ACCOUNTS.dean)
    const res = await dean.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', comment: 'Avis favorable de la faculté.' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('attente_n3')
    const rect = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.rectorate } })
    const n = await prisma.notification.findFirst({ where: { eventId, userId: rect.id, type: { not: 'event.submitted.info' } }, orderBy: { createdAt: 'desc' } })
    expect(n?.title).toMatch(/Validation finale/)
    // Pas encore publique
    expect((await anon().get(`/api/public/events/${slug}`)).status).toBe(404)
  })

  it('le Rectorat valide : la manifestation est publiée (accueil, liste publique, Mes manifestations) et les acteurs notifiés', async () => {
    const rect = await login(ACCOUNTS.rectorate)
    const res = await rect.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', budgetAllocated: 50000, budgetCode: `BUD-WF-${Date.now()}`, comment: 'Validation finale.' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('validee')
    expect(res.body.publishedAt).toBeTruthy()

    expect((await anon().get(`/api/public/events/${slug}`)).status).toBe(200)
    const list = await anon().get('/api/public/events?pageSize=100')
    expect(list.body.items.map((e: { id: string }) => e.id)).toContain(eventId)
    const mine = await organizer.get('/api/events?scope=mine&pageSize=100')
    const row = mine.body.items.find((e: { id: string }) => e.id === eventId)
    expect(row).toMatchObject({ status: 'validee', type: 'Conférence nationale' })
    expect(row.submittedAt).toBeTruthy()
    expect(row.history.map((h: { action: string }) => h.action)).toEqual(expect.arrayContaining(['Soumission', 'Validation']))

    const org = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.organizer } })
    const office = await prisma.user.findUniqueOrThrow({ where: { email: 'service.manifestations@univ-annaba.dz' } })
    for (const u of [org, office]) {
      expect(await prisma.notification.count({ where: { eventId, userId: u.id, title: { contains: 'validée' } } }), u.email!).toBeGreaterThan(0)
    }
  })

  it('un refus exige un motif, visible dans Mes manifestations, et notifie l’organisateur', async () => {
    const created = await organizer.post('/api/events').send(proposal({ submit: true }))
    const dean = await login(ACCOUNTS.dean)
    expect((await dean.post(`/api/events/${created.body.id}/validations`).send({ decision: 'refuser', comment: '' })).status).toBe(422)
    const reason = 'Budget insuffisamment justifié pour la restauration.'
    expect((await dean.post(`/api/events/${created.body.id}/validations`).send({ decision: 'refuser', comment: reason })).status).toBe(200)
    const row = (await organizer.get(`/api/events/${created.body.id}`)).body
    expect(row.status).toBe('refusee')
    expect(row.rejectionReason).toBe(reason)
    const org = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.organizer } })
    expect(await prisma.notification.count({ where: { eventId: created.body.id, userId: org.id, body: { contains: reason } } })).toBe(1)
  })
})

describe('Liste des inscrits : présence et attestations', () => {
  it('l’organisateur coche la présence ; seules les personnes présentes reçoivent une attestation', async () => {
    const ev = await prisma.event.findUniqueOrThrow({ where: { slug: 'ciia-2027' } })
    const organizer = await login(ACCOUNTS.organizer)
    const list = await organizer.get(`/api/events/${ev.id}/registrations?status=confirmee&pageSize=100`)
    expect(list.status).toBe(200)
    const withAccount = list.body.items.find((r: { matricule?: string }) => r.matricule)
    expect(withAccount?.matricule).toMatch(/^(\d{12}|(ENS|ATS|EXT|ADM)\d{8})$/)
    const absent = list.body.items.filter((r: { attended: boolean; documents: { certificate?: string } }) => !r.attended && !r.documents.certificate)
    expect(absent.length).toBeGreaterThanOrEqual(2)
    const [present, stays] = absent

    // Un tiers (auteur) ne peut pas pointer
    expect((await (await login(ACCOUNTS.author)).put(`/api/events/${ev.id}/registrations/${present.id}/attendance`).send({ present: true })).status).toBe(403)

    const mark = await organizer.put(`/api/events/${ev.id}/registrations/${present.id}/attendance`).send({ present: true })
    expect(mark.status).toBe(200)
    expect(mark.body).toMatchObject({ attended: true, attendanceMethod: 'MANUAL' })
    // Idempotent ; puis retrait possible tant qu'aucune attestation n'est délivrée
    expect((await organizer.put(`/api/events/${ev.id}/registrations/${present.id}/attendance`).send({ present: true })).status).toBe(200)
    expect((await organizer.put(`/api/events/${ev.id}/registrations/${present.id}/attendance`).send({ present: false })).body.attended).toBe(false)
    await organizer.put(`/api/events/${ev.id}/registrations/${present.id}/attendance`).send({ present: true })

    await endEventNow(ev.id)
    const issue = await organizer.post(`/api/events/${ev.id}/certificates/issue`)
    await prisma.event.update({ where: { id: ev.id }, data: { startDate: ev.startDate, endDate: ev.endDate, endTime: ev.endTime } })
    expect(issue.status).toBe(200)
    const docs = await prisma.generatedDocument.findMany({ where: { kind: 'CERTIFICATE', registrationId: { in: [present.id, stays.id] } } })
    expect(docs.map((d) => d.registrationId)).toEqual([present.id])
    // Aucune attestation n'existe pour une inscription sans présence
    expect(await prisma.generatedDocument.count({ where: { kind: 'CERTIFICATE', registration: { attendances: { none: {} } } } })).toBe(0)

    // Une fois l'attestation délivrée, la présence ne peut plus être retirée
    expect((await organizer.put(`/api/events/${ev.id}/registrations/${present.id}/attendance`).send({ present: false })).status).toBe(409)
  })
})
