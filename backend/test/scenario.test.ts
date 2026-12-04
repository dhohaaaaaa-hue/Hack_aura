/**
 * Scénario officiel de démonstration du jury (22 étapes), exécuté de bout en bout via l'API.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { readPdfMetadata } from '../src/common/pdf.js'
import { prisma } from '../src/common/prisma.js'
import { ACCOUNTS, anon, endEventNow, inDays, login, makePdf } from './helpers.js'

type Agent = Awaited<ReturnType<typeof login>>

const pdfParser = (res: NodeJS.ReadableStream & { setEncoding: (e: string) => void; on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

describe('Scénario officiel du jury (22 étapes)', () => {
  let labDirector: Agent, dean: Agent, rectorate: Agent, author: Agent, president: Agent, ats: Agent
  let eventId = ''
  let slug = ''
  let submissionId = ''
  let evaluatorEmails: string[] = []
  let registrationRef = ''
  let accessToken = ''
  let qrToken = ''
  let certificateCode = ''

  beforeAll(async () => {
    labDirector = await login(ACCOUNTS.labDirector)
    dean = await login(ACCOUNTS.dean)
    rectorate = await login(ACCOUNTS.rectorate)
    author = await login(ACCOUNTS.author)
    ats = await login(ACCOUNTS.ats)
  })

  it('1. le directeur de laboratoire crée une journée d’étude', async () => {
    const res = await labDirector.post('/api/events').send({
      title: 'Journée d’étude sur l’IA générative et l’enseignement supérieur',
      type: 'Journée d’étude',
      description: 'Journée consacrée aux usages, aux risques et aux bonnes pratiques de l’IA générative dans l’enseignement supérieur et la recherche.',
      objectives: ['Partager les retours d’expérience.', 'Proposer une charte d’usage.'],
      themes: ['IA générative', 'Pédagogie', 'Éthique'],
      responsible: 'Pr. Nabil Farah',
      startDate: inDays(45),
      endDate: inDays(45),
      location: 'Amphithéâtre B, Campus Sidi Amar',
      submissionDeadline: inDays(20),
      budget: 350000,
    })
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('brouillon')
    expect(res.body.laboratory).toMatch(/LRI/)
    eventId = res.body.id
    slug = res.body.slug
  })

  it('2. la proposition est soumise à validation', async () => {
    const res = await labDirector.post(`/api/events/${eventId}/submit`)
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('attente_n2')
    // Non publiée tant que N3 n'a pas validé
    expect((await anon().get(`/api/public/events/${slug}`)).status).toBe(404)
  })

  it('3. le doyen accepte la demande', async () => {
    const res = await dean.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', comment: 'Pertinence avérée, salle disponible.', relevance: 5, resourcesNote: 'Amphithéâtre B réservé.' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('attente_n3')
    // Le rectorat ne peut pas décider à la place du doyen, et inversement
    expect((await dean.post(`/api/events/${eventId}/validations`).send({ decision: 'valider' })).status).toBe(403)
  })

  it('4. le Rectorat valide définitivement le budget et attribue un code budgétaire', async () => {
    const res = await rectorate.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', budgetAllocated: 300000, budgetCode: 'BUD-2027-JE-IAG', comment: 'Budget arrêté à 300 000 DA.' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('validee')
    expect(res.body.budgetCode).toBe('BUD-2027-JE-IAG')
    expect(res.body.budgetAllocated).toBe(300000)
    const levels = res.body.history.map((h: { level: string; action: string }) => `${h.level}:${h.action}`)
    expect(levels).toEqual(expect.arrayContaining(['Doyen:Validation', 'Rectorat:Validation']))
    for (const h of res.body.history) {
      expect(h.actor).toBeTruthy()
      expect(h.timestamp).toBeTruthy()
    }
  })

  it('5. la page publique devient accessible (sans authentification)', async () => {
    const res = await anon().get(`/api/public/events/${slug}`)
    expect(res.status).toBe(200)
    expect(res.body.title).toMatch(/IA générative/)
    expect(res.body.themes).toEqual(['IA générative', 'Pédagogie', 'Éthique'])
    expect(res.body.budget).toBe(0) // données internes non exposées
    expect(res.body.history).toEqual([])
  })

  it('préparation : comité scientifique (6 membres, 2 externes) et appel à communications', async () => {
    const members: Array<[string, 'president' | 'membre']> = [
      [ACCOUNTS.president, 'president'],
      [ACCOUNTS.evaluator, 'membre'],
      [ACCOUNTS.mansouri, 'membre'],
      [ACCOUNTS.laurent, 'membre'],
      [ACCOUNTS.chaouch, 'membre'],
    ]
    for (const [email, role] of members) {
      const res = await labDirector.post(`/api/events/${eventId}/committee`).send({ email, role, isEvaluator: role === 'membre' })
      expect(res.status).toBe(201)
    }
    const committee = (await labDirector.get(`/api/events/${eventId}/committee`)).body
    expect(committee).toHaveLength(5)
    expect(committee.filter((m: { isExternal: boolean }) => m.isExternal)).toHaveLength(2)
    const cfp = await labDirector.put(`/api/events/${eventId}/cfp`).send({ published: true, deadline: inDays(20), reviewDeadline: inDays(25), instructions: 'PDF anonyme, 6 pages.', reviewersPerSubmission: 2 })
    expect(cfp.status).toBe(200)
    expect(cfp.body.cfp.isOpen).toBe(true)
    president = await login(ACCOUNTS.president, 'president_comite')
  })

  it('6. un auteur externe soumet une communication (numéro unique + accusé de réception)', async () => {
    const pdf = await makePdf({ title: 'IA générative — Walid Mansouri, Université de Guelma', author: 'Walid Mansouri' })
    const theme = (await anon().get(`/api/public/events/${slug}`)).body.themeOptions[0].id
    const res = await author
      .post(`/api/events/${eventId}/submissions`)
      .field('title', 'Évaluer l’impact de l’IA générative sur l’apprentissage des étudiants de licence')
      .field('abstract', 'Nous présentons une étude menée auprès de 400 étudiants de licence afin de mesurer l’effet de l’usage encadré des assistants conversationnels sur les résultats et la motivation, avec un protocole quasi expérimental.')
      .field('keywords', JSON.stringify(['IA générative', 'Pédagogie', 'Évaluation']))
      .field('authors', JSON.stringify([{ name: 'Walid Mansouri', email: 'w.mansouri@univ-guelma.dz', affiliation: 'Université 8 Mai 1945 – Guelma' }, { name: 'Imane Khelifi', email: 'i.khelifi@univ-annaba.dz', affiliation: 'LRI, Université Badji Mokhtar – Annaba' }]))
      .field('themeId', theme)
      .field('anonymityConfirmed', 'true')
      .attach('file', pdf, { filename: 'article-mansouri.pdf', contentType: 'application/pdf' })
    expect(res.status).toBe(201)
    expect(res.body.code).toMatch(/^[A-Z0-9]+-0001$/)
    submissionId = res.body.id
    const notif = await prisma.notification.findFirst({ where: { type: 'submission.created', title: { contains: res.body.code } } })
    expect(notif).toBeTruthy()
  })

  it('7-8. deux évaluateurs éligibles sont affectés automatiquement, aucun de l’établissement des auteurs', async () => {
    const detail = (await president.get(`/api/submissions/${submissionId}`)).body
    expect(detail.viewerRelation).toBe('committee')
    expect(detail.assignmentsDetail).toHaveLength(2)
    for (const a of detail.assignmentsDetail) {
      // Auteurs : Guelma ET UBMA → seuls les membres externes (Lyon, Sfax) sont éligibles
      expect(a.evaluatorInstitution).not.toMatch(/Guelma|Badji Mokhtar/)
    }
    evaluatorEmails = await Promise.all(
      detail.assignmentsDetail.map(async (a: { evaluatorId: string }) => (await prisma.user.findUniqueOrThrow({ where: { id: a.evaluatorId } })).email),
    )
    expect(evaluatorEmails.sort()).toEqual([ACCOUNTS.chaouch, ACCOUNTS.laurent].sort())
  })

  it('9. les évaluateurs ne voient pas l’identité des auteurs (filtrage côté serveur, PDF anonymisé)', async () => {
    for (const email of evaluatorEmails) {
      const ev = await login(email)
      const list = await ev.get('/api/submissions?scope=review')
      const mine = list.body.find((s: { id: string }) => s.id === submissionId)
      expect(mine).toBeTruthy()
      const raw = JSON.stringify(mine)
      expect(raw).not.toMatch(/Mansouri|Khelifi|Guelma|guelma|Badji|article-mansouri/)
      expect(mine.authors).toEqual([])
      const detail = await ev.get(`/api/submissions/${submissionId}`)
      expect(JSON.stringify(detail.body)).not.toMatch(/Mansouri|Guelma|w\.mansouri/)
      const file = await ev.get(`/api/submissions/${submissionId}/file`).buffer(true).parse(pdfParser as never)
      expect(file.status).toBe(200)
      const meta = await readPdfMetadata(file.body as Buffer)
      expect(meta.author ?? '').toBe('')
      expect(meta.title).not.toMatch(/Mansouri/)
      expect(file.headers['content-disposition']).not.toMatch(/mansouri/i)
    }
  })

  it('10. les évaluateurs rendent leurs évaluations (note pondérée calculée)', async () => {
    const scores = [{ pertinence: 5, originalite: 4, methodologie: 4, presentation: 5 }, { pertinence: 4, originalite: 4, methodologie: 5, presentation: 4 }]
    for (const [i, email] of evaluatorEmails.entries()) {
      const ev = await login(email)
      const res = await ev.put(`/api/submissions/${submissionId}/evaluation`).send({
        scores: scores[i],
        recommendation: 'accepte',
        generalAssessment: 'Étude rigoureuse et pertinente pour la communauté.',
        commentsAuthors: 'Très bon travail ; précisez la taille des groupes témoins dans la section 3.',
        commentsCommittee: `CONFIDENTIEL-${i} : je connais bien ce domaine, acceptation recommandée.`,
      })
      expect(res.status).toBe(200)
      expect(res.body.reviews[0].overallScore).toBeGreaterThan(15)
    }
  })

  it('11. le président du comité accepte la communication', async () => {
    const res = await president.post(`/api/submissions/${submissionId}/decision`).send({ decision: 'accepte', comment: 'Félicitations, présentation orale de 20 minutes.' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('accepte')
  })

  it('12. l’auteur reçoit un rapport d’évaluation anonymisé', async () => {
    const res = await author.get(`/api/submissions/${submissionId}`)
    expect(res.body.finalDecision).toBe('accepte')
    expect(res.body.reviews).toHaveLength(2)
    const raw = JSON.stringify(res.body)
    expect(raw).not.toMatch(/Laurent|Chaouch|Lyon|Sfax|CONFIDENTIEL/)
    expect(res.body.reviews.map((r: { reviewerCode: string }) => r.reviewerCode)).toEqual(['Évaluateur A', 'Évaluateur B'])
    const pdf = await author.get(`/api/submissions/${submissionId}/report`).buffer(true).parse(pdfParser as never)
    expect(pdf.status).toBe(200)
    expect(pdf.headers['content-type']).toBe('application/pdf')
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    expect(await prisma.notification.count({ where: { type: 'submission.decision' } })).toBeGreaterThan(0)
  })

  it('13. un participant s’inscrit (sans compte)', async () => {
    const res = await anon().post(`/api/events/${eventId}/registrations`).send({ firstName: 'Lina', lastName: 'Haddad', email: 'lina.haddad@exemple.dz', institution: 'Université de Constantine 1', category: 'etudiant' })
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('paiement_attente')
    expect(res.body.amount).toBe(2000)
    registrationRef = res.body.reference
    accessToken = res.body.accessToken
    qrToken = res.body.qrCode
  })

  it('14. la première tentative de paiement échoue — l’inscription reste en attente', async () => {
    const res = await anon().post(`/api/registrations/${registrationRef}/payments`).set('X-Registration-Token', accessToken).send({ provider: 'CIB', idempotencyKey: 'scenario-attempt-1', cardNumber: '4000 0000 0000 0002' })
    expect(res.status).toBe(200)
    expect(res.body.transaction.status).toBe('failed')
    expect(res.body.registration.status).toBe('paiement_attente')
  })

  it('15-16. la seconde tentative réussit, sans doublon d’inscription ni de paiement', async () => {
    const res = await anon().post(`/api/registrations/${registrationRef}/payments`).set('X-Registration-Token', accessToken).send({ provider: 'CIB', idempotencyKey: 'scenario-attempt-2', cardNumber: '4242 4242 4242 4242' })
    expect(res.body.transaction.status).toBe('succeeded')
    expect(res.body.registration.status).toBe('payee')
    // Rejeu de la même requête (double clic, réseau) : même transaction, rien de nouveau
    const replay = await anon().post(`/api/registrations/${registrationRef}/payments`).set('X-Registration-Token', accessToken).send({ provider: 'CIB', idempotencyKey: 'scenario-attempt-2', cardNumber: '4242 4242 4242 4242' })
    expect(replay.body.replayed).toBe(true)
    expect(replay.body.transaction.reference).toBe(res.body.transaction.reference)
    // Troisième tentative avec une nouvelle clé : refusée, aucun débit
    const third = await anon().post(`/api/registrations/${registrationRef}/payments`).set('X-Registration-Token', accessToken).send({ provider: 'CIB', idempotencyKey: 'scenario-attempt-3', cardNumber: '4242 4242 4242 4242' })
    expect(third.status).toBe(409)
    // Nouvelle inscription avec le même e-mail : pas de doublon
    const again = await anon().post(`/api/events/${eventId}/registrations`).send({ firstName: 'Lina', lastName: 'Haddad', email: 'lina.haddad@exemple.dz', institution: 'Université X', category: 'etudiant' })
    expect(again.status).toBe(409)
    const reg = await prisma.registration.findUniqueOrThrow({ where: { reference: registrationRef }, include: { transactions: true, payment: true, documents: true } })
    expect(await prisma.registration.count({ where: { eventId, email: 'lina.haddad@exemple.dz' } })).toBe(1)
    expect(reg.transactions).toHaveLength(2)
    expect(reg.transactions.filter((t) => t.status === 'SUCCEEDED')).toHaveLength(1)
    expect(await prisma.payment.count({ where: { registrationId: reg.id } })).toBe(1)
    expect(reg.documents.filter((d) => d.kind === 'RECEIPT')).toHaveLength(1)
  })

  it('17. le participant reçoit un reçu PDF', async () => {
    const res = await anon().get(`/api/registrations/${registrationRef}/receipt?token=${accessToken}`).buffer(true).parse(pdfParser as never)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    expect((res.body as Buffer).length).toBeGreaterThan(2000)
    // Sans jeton : refusé
    expect((await anon().get(`/api/registrations/${registrationRef}/receipt`)).status).toBe(403)
  })

  it('18. le participant télécharge son badge personnalisé', async () => {
    const res = await anon().get(`/api/registrations/${registrationRef}/badge?token=${accessToken}`).buffer(true).parse(pdfParser as never)
    expect(res.status).toBe(200)
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
  })

  it('19-20. l’agent ATS scanne le QR du badge : présence enregistrée, sans doublon', async () => {
    const scan = await ats.post('/api/attendance/scan').send({ code: `R6B:${qrToken}` })
    expect(scan.status).toBe(200)
    expect(scan.body.result).toBe('OK')
    expect(scan.body.participant.name).toBe('Lina Haddad')
    const again = await ats.post('/api/attendance/scan').send({ code: `R6B:${qrToken}` })
    expect(again.body.result).toBe('ALREADY_CHECKED_IN')
    expect(await prisma.attendance.count({ where: { registration: { reference: registrationRef } } })).toBe(1)
  })

  it('21. le participant reçoit son attestation après la manifestation', async () => {
    // Avant la fin de la manifestation : 403, aucun PDF, aucune attestation créée
    const before = await anon().get(`/api/registrations/${registrationRef}/certificate?token=${accessToken}`)
    expect(before.status).toBe(403)
    expect(before.body.error.message).toBe('Disponible après la fin de l’événement')
    expect((await labDirector.post(`/api/events/${eventId}/certificates/issue`)).status).toBe(403)
    expect(await prisma.generatedDocument.count({ where: { kind: 'CERTIFICATE', registration: { reference: registrationRef } } })).toBe(0)
    // La manifestation se termine
    await endEventNow(eventId)
    const issue = await labDirector.post(`/api/events/${eventId}/certificates/issue`)
    expect(issue.body.issued).toBe(1)
    const res = await anon().get(`/api/registrations/${registrationRef}/certificate?token=${accessToken}`).buffer(true).parse(pdfParser as never)
    expect(res.status).toBe(200)
    const reg = await anon().get(`/api/registrations/${registrationRef}?token=${accessToken}`)
    certificateCode = reg.body.documents.certificate
    expect(certificateCode).toMatch(/^ATT-/)
  })

  it('22. l’attestation est vérifiable publiquement via son QR code, sans données privées', async () => {
    const res = await anon().get(`/api/public/verify/${certificateCode}`)
    expect(res.status).toBe(200)
    expect(res.body.valid).toBe(true)
    expect(res.body.kind).toBe('CERTIFICATE')
    expect(res.body.holder).toBe('Lina H.')
    expect(JSON.stringify(res.body)).not.toMatch(/lina\.haddad@|Haddad|Constantine/)
    const fake = await anon().get('/api/public/verify/ATT-2026-FAUX0000')
    expect(fake.body.valid).toBe(false)
  })
})
