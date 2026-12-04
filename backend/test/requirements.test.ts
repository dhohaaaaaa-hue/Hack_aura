/**
 * Critères d'acceptation du CDC v6 non couverts ailleurs : EV-02 (refus motivé), confidentialité
 * (URL signées et temporaires, § 7), IN-02 (webhook de paiement idempotent), CO-04 (double aveugle
 * via l'URL signée).
 */
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/common/prisma.js'
import { signFileToken, verifyFileToken } from '../src/common/storage.js'
import { webhookSignature } from '../src/modules/payments.js'
import { readPdfMetadata } from '../src/common/pdf.js'
import { ACCOUNTS, anon, inDays, login, makePdf } from './helpers.js'

const binary = (res: NodeJS.ReadableStream & { setEncoding: (e: string) => void; on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

describe('EV-02 — un refus renvoie le dossier à l’organisateur avec le motif', () => {
  it('refus du doyen (N2) : statut « refusée », motif visible par l’organisateur, page publique absente', async () => {
    const organizer = await login(ACCOUNTS.organizer)
    const dean = await login(ACCOUNTS.dean)
    const created = await organizer.post('/api/events').send({
      title: 'Atelier de test du refus motivé',
      type: 'Workshop',
      description: 'Atelier destiné à vérifier le circuit de validation et le retour du dossier à l’organisateur.',
      objectives: ['Vérifier le refus motivé.'],
      themes: ['Validation'],
      responsible: 'Dr. Amel Bouzid',
      startDate: inDays(40),
      endDate: inDays(40),
      location: 'Salle 12',
      submissionDeadline: inDays(30),
      budget: 50000,
    })
    expect(created.status).toBe(201)
    const id = created.body.id
    expect((await organizer.post(`/api/events/${id}/submit`)).status).toBe(200)

    // Motif obligatoire
    expect((await dean.post(`/api/events/${id}/validations`).send({ decision: 'refuser' })).status).toBe(422)
    const reason = 'Intérêt scientifique insuffisant pour un financement cette année.'
    const res = await dean.post(`/api/events/${id}/validations`).send({ decision: 'refuser', comment: reason })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('refusee')

    const seen = (await organizer.get(`/api/events/${id}`)).body
    expect(seen.status).toBe('refusee')
    expect(seen.permissions.canSubmit).toBe(true) // le dossier revient à l'organisateur
    const last = seen.history.at(-1)
    expect(last.comment).toBe(reason)
    expect(last.timestamp).toBeTruthy()
    expect((await anon().get(`/api/public/events/${created.body.slug}`)).status).toBe(404)
  })
})

describe('§ 7 Confidentialité — manuscrits servis par URL signée et temporaire', () => {
  it('le jeton expire et ne résiste pas à une falsification', () => {
    const { token } = signFileToken('file-1', 'a.pdf', 60, Date.now())
    expect(verifyFileToken(token)).toEqual({ fileId: 'file-1', name: 'a.pdf' })
    expect(verifyFileToken(token, Date.now() + 61_000)).toBeNull()
    const [payload, sig] = token.split('.')
    const forged = Buffer.from(JSON.stringify({ f: 'file-2', n: 'a.pdf', e: 9999999999 })).toString('base64url')
    expect(verifyFileToken(`${forged}.${sig}`)).toBeNull()
    expect(verifyFileToken(`${payload}.${sig.slice(0, -2)}xx`)).toBeNull()
    expect(verifyFileToken('n-importe-quoi')).toBeNull()
  })

  it('l’évaluateur reçoit une URL vers la copie anonymisée ; l’auteur vers son original ; un tiers est refusé', async () => {
    const assignment = await prisma.evaluatorAssignment.findFirstOrThrow({
      where: { status: 'ASSIGNED', submission: { event: { title: { contains: 'CIIA' } } } },
      include: { evaluator: true, submission: { include: { submitter: true } } },
    })
    const evaluator = await login(assignment.evaluator.email!)
    const sid = assignment.submissionId

    const issued = await evaluator.get(`/api/submissions/${sid}/file-url`)
    expect(issued.status).toBe(200)
    expect(issued.body.url).toMatch(/^\/api\/files\/[\w-]+\.[\w-]+$/)
    expect(issued.body.expiresInSeconds).toBe(300)
    expect(issued.body.url).not.toContain('storage')

    // Téléchargeable sans session, PDF sans métadonnées d'auteur
    const file = await anon().get(issued.body.url).buffer(true).parse(binary as never)
    expect(file.status).toBe(200)
    expect(file.headers['cache-control']).toContain('no-store')
    expect(file.headers['content-disposition']).toContain('anonyme')
    const meta = await readPdfMetadata(file.body as Buffer)
    expect(meta.author ?? '').toBe('')

    // Lien altéré : 404
    expect((await anon().get(issued.body.url.slice(0, -3) + 'abc')).status).toBe(404)

    // L'auteur obtient son fichier original
    const author = await login(assignment.submission.submitter.matricule ?? assignment.submission.submitter.email!)
    const own = await author.get(`/api/submissions/${sid}/file-url`)
    expect(own.status).toBe(200)
    expect(own.body.url).not.toBe(issued.body.url)

    // Un agent ATS sans lien avec la soumission : refusé, aucune URL émise
    const stranger = await login(ACCOUNTS.ats)
    expect((await stranger.get(`/api/submissions/${sid}/file-url`)).status).toBe(403)
  })
})

describe('IN-02 — webhook de la passerelle simulée idempotent', () => {
  it('rejouer la même confirmation ne crée ni second paiement ni second badge', async () => {
    const reg = await prisma.registration.findFirstOrThrow({ where: { status: 'PENDING_PAYMENT', amount: { gt: 0 }, payment: null } })
    const tx = await prisma.paymentTransaction.create({
      data: { registrationId: reg.id, reference: `TX-TEST-${Date.now()}`, idempotencyKey: `test-${reg.id}-${Date.now()}`, provider: 'CIB', amount: reg.amount, status: 'PENDING', cardLast4: '4242' },
    })
    const body = { transactionRef: tx.reference, status: 'SUCCEEDED' as const }
    const sig = webhookSignature(JSON.stringify(body))

    // Signature invalide refusée
    expect((await anon().post('/api/payments/webhook').set('X-R6-Client', 'gateway').set('x-gateway-signature', 'faux').send(body)).status).toBe(403)

    const first = await anon().post('/api/payments/webhook').set('X-R6-Client', 'gateway').set('x-gateway-signature', sig).send(body)
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ ok: true, replay: false, status: 'SUCCEEDED' })
    const again = await anon().post('/api/payments/webhook').set('X-R6-Client', 'gateway').set('x-gateway-signature', sig).send(body)
    expect(again.body).toMatchObject({ ok: true, replay: true, status: 'SUCCEEDED' })

    expect(await prisma.payment.count({ where: { registrationId: reg.id } })).toBe(1)
    expect(await prisma.generatedDocument.count({ where: { registrationId: reg.id, kind: 'BADGE' } })).toBe(1)
    expect((await prisma.registration.findUniqueOrThrow({ where: { id: reg.id } })).status).toBe('CONFIRMED')
  })
})

describe('CO-01 — soumissions refusées après la date limite', () => {
  it('une soumission après la clôture de l’appel est refusée (422), sans rien créer', async () => {
    const ev = await prisma.event.findFirstOrThrow({ where: { status: 'APPROVED', cfpPublished: true, submissionDeadline: { lt: new Date(Date.now() - 86400_000) } }, include: { themes: true } })
    const before = await prisma.submission.count({ where: { eventId: ev.id } })
    const author = await login(ACCOUNTS.author)
    const res = await author
      .post(`/api/events/${ev.id}/submissions`)
      .field('title', 'Soumission tardive pour vérifier la date limite')
      .field('abstract', 'Résumé suffisamment long pour passer la validation des champs et atteindre le contrôle de la date limite côté serveur.')
      .field('keywords', JSON.stringify(['test', 'délai', 'clôture']))
      .field('authors', JSON.stringify([{ name: 'Walid Mansouri', email: 'w.mansouri@univ-guelma.dz', affiliation: 'Université 8 Mai 1945 – Guelma' }]))
      .field('themeId', ev.themes[0].id)
      .field('anonymityConfirmed', 'true')
      .attach('file', await makePdf({ title: 'Tardif' }), { filename: 'tardif.pdf', contentType: 'application/pdf' })
    expect(res.status).toBe(422)
    expect(res.body.error.message).toMatch(/date limite/i)
    expect(await prisma.submission.count({ where: { eventId: ev.id } })).toBe(before)
  })
})

describe('§ 7 Performance — page publique en cache pour les visiteurs', () => {
  it('réponse anonyme cachable 30 s ; réponse d’un utilisateur connecté jamais en cache', async () => {
    const pub = await anon().get('/api/public/events?pageSize=5')
    expect(pub.headers['cache-control']).toBe('public, max-age=30, stale-while-revalidate=120')
    const slug = pub.body.items[0].slug
    expect((await anon().get(`/api/public/events/${slug}`)).headers['cache-control']).toContain('public')
    expect((await anon().get('/api/public/events/inexistante')).headers['cache-control'] ?? '').not.toContain('public')
    const user = await login(ACCOUNTS.participant)
    expect((await user.get(`/api/public/events/${slug}`)).headers['cache-control']).toBe('private, no-store')
  })
})
