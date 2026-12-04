import { beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { pdfMetadata } from '../src/lib/pdf.js'
import { reportContent } from '../src/modules/reviews.js'
import { loadSubmission } from '../src/modules/submissions.js'
import { ACCOUNTS, anon, approvedEvent, binaryParser, inDays, login, makePdf, type Agent } from './helpers.js'

const criteria = [
  { label: 'Originalité', weight: 40 },
  { label: 'Rigueur', weight: 40 },
  { label: 'Clarté', weight: 20 },
]

describe('M3 — cycle d’une soumission (W2), double aveugle', () => {
  let org: Agent, author: Agent, president: Agent
  let eventId = ''
  let themeId = ''
  let sid = ''
  let evaluators: Record<string, Agent> = {}

  beforeAll(async () => {
    const ev = await approvedEvent({ title: 'Journée d’étude de test du double aveugle' })
    org = ev.org
    eventId = ev.id
    themeId = ev.themes[0].id
    for (const [email, role] of [
      [ACCOUNTS.president, 'PRESIDENT'],
      [ACCOUNTS.evaluator, 'EVALUATOR'],
      [ACCOUNTS.externalLyon, 'EVALUATOR'],
      [ACCOUNTS.externalSfax, 'EVALUATOR'],
    ]) {
      expect((await org.post(`/api/events/${eventId}/committee`).send({ email, role })).status).toBe(201)
    }
    author = await login(ACCOUNTS.author)
    president = await login(ACCOUNTS.president)
  })

  const submit = (agent: Agent, over: Record<string, string> = {}) =>
    agent
      .post(`/api/events/${eventId}/submissions`)
      .field('themeId', over.themeId ?? themeId)
      .field('title', 'Évaluer l’impact de l’IA générative sur l’apprentissage')
      .field('abstract', 'Nous présentons une étude menée auprès de 400 étudiants de licence afin de mesurer l’effet de l’usage encadré des assistants conversationnels sur les résultats et la motivation.')
      .field('keywords', JSON.stringify(['IA générative', 'pédagogie', 'évaluation']))
      .field('authors', JSON.stringify([
        { fullName: 'Walid Mansouri', email: 'w.mansouri@univ-guelma.dz', affiliation: 'Université 8 Mai 1945 – Guelma' },
        { fullName: 'Imene Khelifi', email: 'i.khelifi@univ-annaba.dz', affiliation: 'LRI, Université Badji Mokhtar – Annaba' },
      ]))

  it('CO-01 : appel publié avec critères dont la somme des poids fait 100 %', async () => {
    const body = { open: true, format: 'PDF anonymisé, 6 pages.', submissionDeadline: inDays(10), reviewDeadline: inDays(20), reviewersPerSubmission: 2, criteria }
    expect((await org.put(`/api/events/${eventId}/cfp`).send({ ...body, criteria: [{ label: 'Seul', weight: 50 }] })).status).toBe(400)
    expect((await author.put(`/api/events/${eventId}/cfp`).send(body)).status).toBe(403)
    expect((await org.put(`/api/events/${eventId}/cfp`).send(body)).status).toBe(200)
  })

  it('CO-02 : soumission en ligne → numéro et accusé de réception ; PDF obligatoire', async () => {
    expect((await submit(author)).status).toBe(400) // sans fichier
    const res = await submit(author).attach('file', await makePdf(), { filename: 'mansouri-guelma.pdf', contentType: 'application/pdf' })
    expect(res.status).toBe(201)
    expect(res.body.acknowledgment.number).toMatch(/^[A-Z0-9]+-0001$/)
    sid = res.body.id
    const me = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.author } })
    expect(await prisma.notification.count({ where: { userId: me.id, subject: { contains: res.body.acknowledgment.number } } })).toBe(1)
    const fake = await submit(author).attach('file', Buffer.from('pas un pdf'), { filename: 'x.pdf', contentType: 'application/pdf' })
    expect(fake.status).toBe(400)
  })

  it('CO-03 : deux évaluateurs affectés automatiquement, aucun de l’institution d’un auteur', async () => {
    const a = await prisma.assignment.findMany({ where: { submissionId: sid }, include: { evaluator: { include: { institution: true } } } })
    expect(a).toHaveLength(2)
    const insts = a.map((x) => x.evaluator.institution.name)
    expect(insts).not.toContain('Université Badji Mokhtar – Annaba') // co-auteur UBMA
    expect(insts).not.toContain('Université 8 Mai 1945 – Guelma')
    expect(a.map((x) => x.evaluator.email).sort()).toEqual([ACCOUNTS.externalSfax, ACCOUNTS.externalLyon].sort())
    for (const x of a) evaluators[x.evaluator.email] = await login(x.evaluator.email)
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: sid } })).status).toBe('UNDER_REVIEW')
  })

  it('CO-04 : l’évaluateur ne voit ni noms ni affiliations, y compris dans l’API et le PDF', async () => {
    const ev = evaluators[ACCOUNTS.externalLyon]
    const res = await ev.get(`/api/submissions/${sid}`)
    expect(res.status).toBe(200)
    const raw = JSON.stringify(res.body)
    for (const leak of ['Mansouri', 'Khelifi', 'Guelma', 'Badji', 'guelma.dz', 'mansouri-guelma.pdf', 'submitter', 'authors', 'affiliation']) expect(raw).not.toContain(leak)
    const list = JSON.stringify((await ev.get('/api/reviews/mine')).body)
    expect(list).not.toContain('Mansouri')

    const url = (await ev.get(`/api/submissions/${sid}/file-url`)).body.url
    const file = await anon().get(url).buffer(true).parse(binaryParser as never)
    expect(file.status).toBe(200)
    expect(file.headers['content-disposition']).toContain('anonyme')
    const meta = await pdfMetadata(file.body as Buffer)
    expect(meta.author).toBe('')
    expect(meta.subject).toBe('')
    expect((await anon().get(url.slice(0, -4) + 'AAAA')).status).toBe(404)
    expect((await (await login(ACCOUNTS.student)).get(`/api/submissions/${sid}/file-url`)).status).toBe(403)
  })

  it('CO-05 : grille pondérée, note globale calculée, commentaires auteurs et confidentiel', async () => {
    const ev = evaluators[ACCOUNTS.externalLyon]
    const view = (await ev.get(`/api/submissions/${sid}`)).body
    const ids = view.criteria.map((c: { id: string }) => c.id)
    const partial = await ev.post(`/api/assignments/${view.assignment.id}/evaluation`).send({ scores: { [ids[0]]: 5 }, recommendation: 'ACCEPTED', commentToAuthors: 'Très bon travail, à présenter en session orale.' })
    expect(partial.status).toBe(422)
    const res = await ev.post(`/api/assignments/${view.assignment.id}/evaluation`).send({ scores: { [ids[0]]: 5, [ids[1]]: 4, [ids[2]]: 3 }, recommendation: 'ACCEPTED', commentToAuthors: 'Très bon travail, à présenter en session orale.', commentToCommittee: 'CONFIDENTIEL-LYON' })
    expect(res.status).toBe(201)
    expect(res.body.assignment.evaluation.total).toBe(16.8) // (5×40 + 4×40 + 3×20)/5/100×20
    expect((await ev.post(`/api/assignments/${view.assignment.id}/evaluation`).send({ scores: { [ids[0]]: 1, [ids[1]]: 1, [ids[2]]: 1 }, recommendation: 'REJECTED', commentToAuthors: 'Deuxième tentative refusée par le serveur.' })).status).toBe(409)
  })

  it('l’auteur ne voit pas les évaluateurs ; pas de rapport avant la décision', async () => {
    const res = await author.get(`/api/submissions/${sid}`)
    const raw = JSON.stringify(res.body)
    for (const leak of ['Laurent', 'Chaouch', 'Lyon', 'Sfax', 'evaluator', 'CONFIDENTIEL']) expect(raw).not.toContain(leak)
    expect(res.body.reviews).toEqual([])
    expect(res.body.reviewProgress).toEqual({ assigned: 2, done: 1 })
    expect((await author.get(`/api/submissions/${sid}/report`)).status).toBe(409)
  })

  it('CO-06 : tableau de bord du président (avancement, notes, retard) et relance', async () => {
    await prisma.assignment.updateMany({ where: { submissionId: sid, status: 'ASSIGNED' }, data: { dueAt: new Date(Date.now() - 86400_000) } })
    const board = (await president.get(`/api/events/${eventId}/review-board`)).body
    expect(board.progress).toMatchObject({ submissions: 1, reviewsExpected: 2, reviewsDone: 1, late: 1 })
    expect(board.submissions[0].reviews.map((r: { evaluator: string }) => r.evaluator).sort()).toEqual(['Anis Chaouch', 'Sophie Laurent'])
    expect(board.submissions[0].reviews.find((r: { evaluator: string }) => r.evaluator === 'Sophie Laurent').commentToCommittee).toBe('CONFIDENTIEL-LYON')
    expect(board.lateReviews).toHaveLength(1)
    expect((await president.post(`/api/events/${eventId}/remind-late`)).body.reminded).toBe(1)
    expect((await president.post(`/api/events/${eventId}/remind-late`)).body.reminded).toBe(0) // une fois par 24 h
    expect((await (await login(ACCOUNTS.evaluator)).get(`/api/events/${eventId}/review-board`)).status).toBe(403)
    expect((await author.get(`/api/events/${eventId}/review-board`)).status).toBe(403)
  })

  it('W2.4 / CO-07 : le président accepte ; l’auteur reçoit le rapport anonymisé', async () => {
    expect((await author.post(`/api/submissions/${sid}/decision`).send({ decision: 'ACCEPTED' })).status).toBe(403)
    const res = await president.post(`/api/submissions/${sid}/decision`).send({ decision: 'ACCEPTED', note: 'Acceptée en session orale.' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ACCEPTED')
    const view = (await author.get(`/api/submissions/${sid}`)).body
    expect(view.statusLabel).toBe('Acceptée')
    expect(view.reviews).toHaveLength(1)
    expect(view.reviews[0].label).toMatch(/^Évaluateur [AB]$/)
    const raw = JSON.stringify(view)
    for (const leak of ['Laurent', 'Chaouch', 'CONFIDENTIEL', 'commentToCommittee']) expect(raw).not.toContain(leak)
    const pdf = await author.get(`/api/submissions/${sid}/report`).buffer(true).parse(binaryParser as never)
    expect(pdf.status).toBe(200)
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
    const text = reportContent(await loadSubmission(sid)).map((l) => l.text).join('\n')
    expect(text).toMatch(/Évaluateur [AB] — 16\.80 \/ 20/)
    expect(text).toContain('Très bon travail')
    for (const leak of ['Laurent', 'Chaouch', 'Lyon', 'Sfax', 'CONFIDENTIEL']) expect(text).not.toContain(leak)
    expect((await president.post(`/api/submissions/${sid}/decision`).send({ decision: 'REJECTED' })).status).toBe(409)
    const logs = await prisma.activityLog.findMany({ where: { entityId: sid }, select: { action: true } })
    expect(logs.map((l) => l.action)).toEqual(expect.arrayContaining(['submission.created', 'evaluation.submitted', 'submission.decision.accepted']))
  })

  it('CO-01 : soumission refusée après la date limite', async () => {
    await prisma.event.update({ where: { id: eventId }, data: { submissionDeadline: new Date(Date.now() - 60_000) } })
    const res = await submit(author).attach('file', await makePdf(), { filename: 'tardif.pdf', contentType: 'application/pdf' })
    expect(res.status).toBe(422)
    expect(res.body.error.message).toMatch(/date limite/)
  })
})

describe('Jeu de démonstration M3', () => {
  it('12 soumissions de 3 institutions, 2 évaluateurs chacune, sans conflit d’intérêts', async () => {
    const subs = await prisma.submission.findMany({
      where: { event: { title: { contains: 'CIIA' } } },
      include: { authors: true, assignments: { include: { evaluator: true } } },
    })
    expect(subs).toHaveLength(12)
    expect(new Set(subs.flatMap((s) => s.authors.map((a) => a.institutionId))).size).toBe(3)
    for (const s of subs) {
      expect(s.assignments).toHaveLength(2)
      for (const a of s.assignments) expect(s.authors.map((x) => x.institutionId)).not.toContain(a.evaluator.institutionId)
    }
  })
})
