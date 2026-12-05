/**
 * Circuit complet avec avis du directeur de laboratoire :
 * organisateur (soumission) → directeur du laboratoire porteur (avis officiel PDF) → doyen (accepter / refuser la demande)
 * → Rectorat (validation finale) → publication (page d'accueil, liste publique).
 */
import { beforeAll, describe, expect, it } from 'vitest'
import type { Agent } from 'supertest'
import { prisma } from '../src/common/prisma.js'
import { ACCOUNTS, anon, inDays, login, makePdf } from './helpers.js'

const proposal = (title: string) => ({
  title,
  type: 'Journée d’étude',
  description: 'Journée d’étude créée par les tests automatisés pour vérifier l’avis du directeur de laboratoire.',
  objectives: ['Vérifier le circuit avec avis du laboratoire.'],
  themes: ['Tests automatisés'],
  responsible: 'Dr. Amina Bouzid',
  laboratory: 'LRI',
  startDate: inDays(70),
  endDate: inDays(70),
  location: 'Auditorium de test',
  budget: 0,
  budgetLines: [{ category: 'Restauration', label: 'Pauses café', amount: 30000 }],
  fees: { communicant: 2000, auditeur: 1500, etudiant: 500, personnel: 1000 },
  submit: true,
})

const binary = (res: NodeJS.ReadableStream & { on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

describe('Avis du directeur de laboratoire puis décision du doyen et du Rectorat', () => {
  let organizer: Agent, labDirector: Agent, otherLabDirector: Agent, dean: Agent, rectorate: Agent, deptHead: Agent
  let eventId = ''
  let avisPdf: Buffer
  const title = `Journée d’étude avec avis ${Date.now().toString(36)}`

  beforeAll(async () => {
    organizer = await login(ACCOUNTS.organizer)
    labDirector = await login(ACCOUNTS.labDirector, 'directeur_labo')
    otherLabDirector = await login('y.aouissi@univ-annaba.dz', 'directeur_labo')
    dean = await login(ACCOUNTS.dean, 'doyen')
    rectorate = await login(ACCOUNTS.rectorate, 'rectorat')
    deptHead = await login(ACCOUNTS.deptHead, 'chef_departement')
    avisPdf = await makePdf({ title: 'Avis du directeur du LRI', text: 'Avis favorable du directeur du laboratoire.' })
  })

  it('1. l’organisateur soumet : le dossier attend l’avis du directeur du laboratoire, qui est notifié', async () => {
    const res = await organizer.post('/api/events').send(proposal(title))
    expect(res.status).toBe(201)
    eventId = res.body.id
    expect(res.body.status).toBe('attente_avis')
    expect(res.body.history.at(-1).comment).toMatch(/directeur du laboratoire/)
    const director = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.labDirector } })
    const notif = await prisma.notification.findFirst({ where: { userId: director.id, eventId, type: 'event.avis.requested' } })
    expect(notif).not.toBeNull()
    // Le doyen n'est pas encore saisi
    const deanUser = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.dean } })
    expect(await prisma.notification.count({ where: { userId: deanUser.id, eventId, type: 'event.submitted' } })).toBe(0)
  })

  it('2. la proposition apparaît dans la rubrique « Avis » du directeur du laboratoire, avec ses documents', async () => {
    const list = await labDirector.get('/api/events?scope=mine&pageSize=100')
    const row = list.body.items.find((e: { id: string }) => e.id === eventId)
    expect(row).toBeTruthy()
    expect(row.permissions.canSubmitAvis).toBe(true)
    expect(row.organizerName).toMatch(/Bouzid/)
    const pdf = await labDirector.get(`/api/events/${eventId}/proposal.pdf`).buffer(true).parse(binary as never)
    expect(pdf.status).toBe(200)
    // Le doyen ne peut pas encore décider
    const deanView = await dean.get(`/api/events/${eventId}`)
    expect(deanView.body.permissions.canDecideN2).toBe(false)
    expect((await dean.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', comment: '' })).status).toBe(409)
  })

  it('3. contrôles : directeur d’un autre laboratoire refusé, document PDF valide, motif pour un avis réservé', async () => {
    const other = await otherLabDirector.post(`/api/events/${eventId}/avis`).field('opinion', 'favorable').attach('file', avisPdf, { filename: 'avis.pdf', contentType: 'application/pdf' })
    expect(other.status).toBe(403)
    const noFileNoReason = await labDirector.post(`/api/events/${eventId}/avis`).field('opinion', 'defavorable')
    expect(noFileNoReason.status).toBe(400)
    const notPdf = await labDirector
      .post(`/api/events/${eventId}/avis`)
      .field('opinion', 'favorable')
      .attach('file', Buffer.from('pas un pdf'), { filename: 'avis.pdf', contentType: 'application/pdf' })
    expect(notPdf.status).toBe(400)
    const noReason = await labDirector.post(`/api/events/${eventId}/avis`).field('opinion', 'reserve').attach('file', avisPdf, { filename: 'avis.pdf', contentType: 'application/pdf' })
    expect(noReason.status).toBe(400)
    // L'organisateur ne peut plus modifier ni retirer de pièce pendant l'avis
    expect((await organizer.put(`/api/events/${eventId}`).send(proposal(title))).status).toBe(409)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).status).toBe('PENDING_LAB_OPINION')
  })

  it('4. le directeur dépose son avis PDF : document conservé, auteur et date enregistrés, dossier transmis au doyen (notifié)', async () => {
    const before = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { attachments: true } })
    const res = await labDirector
      .post(`/api/events/${eventId}/avis`)
      .field('opinion', 'favorable')
      .field('comment', 'Thématique au cœur des axes du laboratoire.')
      .attach('file', avisPdf, { filename: 'avis-directeur-LRI.pdf', contentType: 'application/pdf' })
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('attente_n2')
    expect(res.body.labOpinions).toHaveLength(1)
    expect(res.body.labOpinions[0]).toMatchObject({ opinion: 'favorable', label: 'Avis favorable', fileName: 'avis-directeur-LRI.pdf' })
    expect(res.body.labOpinions[0].author).toMatch(/Farah/)
    expect(res.body.history.at(-1)).toMatchObject({ level: 'Directeur de laboratoire', action: 'Avis', fromStatus: 'attente_avis', toStatus: 'attente_n2' })
    // Document distinct : ni la proposition ni les pièces jointes ne sont remplacées
    const after = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { attachments: true, avis: true } })
    expect(after.attachments.length).toBe(before.attachments.length)
    expect(after.avis[0].authorId).toBe((await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.labDirector } })).id)
    const deanUser = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.dean } })
    const notif = await prisma.notification.findFirst({ where: { userId: deanUser.id, eventId, type: 'event.submitted' } })
    expect(notif?.body).toMatch(/avis/)
    // Un second dépôt est refusé
    const again = await labDirector.post(`/api/events/${eventId}/avis`).field('opinion', 'favorable').attach('file', avisPdf, { filename: 'b.pdf', contentType: 'application/pdf' })
    expect(again.status).toBe(409)
  })

  it('5. le doyen lit et télécharge l’avis ; un utilisateur sans lien ne le peut pas', async () => {
    const view = await dean.get(`/api/events/${eventId}`)
    expect(view.body.permissions.canDecideN2).toBe(true)
    const avisId = view.body.labOpinions[0].id
    const file = await dean.get(`/api/events/${eventId}/avis/${avisId}/file`).buffer(true).parse(binary as never)
    expect(file.status).toBe(200)
    expect(file.headers['content-type']).toBe('application/pdf')
    expect((file.body as Buffer).equals(avisPdf)).toBe(true)
    const stranger = await login(ACCOUNTS.author)
    expect((await stranger.get(`/api/events/${eventId}/avis/${avisId}/file`)).status).toBe(403)
    expect((await anon().get(`/api/events/${eventId}/avis/${avisId}/file`)).status).toBe(401)
    // Le chef de département lit aussi le dossier transmis
    expect((await deptHead.get(`/api/events/${eventId}/avis/${avisId}/file`)).status).toBe(200)
  })

  it('6. le doyen accepte la demande : décision, auteur et date enregistrés, transmission au Rectorat notifié', async () => {
    const res = await dean.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', comment: '' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('attente_n3')
    expect(res.body.history.at(-1)).toMatchObject({ level: 'Doyen', action: 'Validation', actor: expect.stringMatching(/./) })
    const rect = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.rectorate } })
    expect(await prisma.notification.count({ where: { userId: rect.id, eventId, type: 'event.pending_n3' } })).toBe(1)
    // L'avis du directeur reste un document distinct de la décision du doyen
    expect(res.body.labOpinions).toHaveLength(1)
  })

  it('7. le Rectorat valide : publication sur la page d’accueil et dans la liste publique ; même statut partout', async () => {
    const inPublic = async () => {
      const r = await anon().get(`/api/public/events?pageSize=100&q=${encodeURIComponent('avis')}`)
      expect(r.status).toBe(200)
      return (r.body.items as Array<{ id: string }>).some((e) => e.id === eventId)
    }
    expect(await inPublic()).toBe(false)
    const res = await rectorate.post(`/api/events/${eventId}/validations`).send({ decision: 'valider', comment: '' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('validee')
    expect(await inPublic()).toBe(true)
    expect((await anon().get(`/api/public/events/${eventId}`)).status).toBe(200)
    for (const agent of [organizer, labDirector, dean, rectorate]) {
      expect((await agent.get(`/api/events/${eventId}`)).body.status).toBe('validee')
    }
  })

  it('8. refus du doyen après avis : motif obligatoire, organisateur et directeur du laboratoire notifiés', async () => {
    const created = await organizer.post('/api/events').send(proposal(`${title} (refus)`))
    const id = created.body.id
    expect(created.body.status).toBe('attente_avis')
    await labDirector.post(`/api/events/${id}/avis`).field('opinion', 'defavorable').field('comment', 'Calendrier en conflit avec le séminaire du laboratoire.').attach('file', avisPdf, { filename: 'avis.pdf', contentType: 'application/pdf' })
    expect((await dean.post(`/api/events/${id}/validations`).send({ decision: 'refuser', comment: '' })).status).toBe(422)
    const res = await dean.post(`/api/events/${id}/validations`).send({ decision: 'refuser', comment: 'Avis défavorable du laboratoire et budget non prioritaire.' })
    expect(res.body.status).toBe('refusee')
    expect(res.body.rejectionReason).toMatch(/budget non prioritaire/)
    const [org, dir] = await Promise.all([ACCOUNTS.organizer, ACCOUNTS.labDirector].map((email) => prisma.user.findUniqueOrThrow({ where: { email } })))
    expect(await prisma.notification.count({ where: { userId: org.id, eventId: id, type: 'event.reject' } })).toBe(1)
    expect(await prisma.notification.count({ where: { userId: dir.id, eventId: id, type: 'event.reject.info' } })).toBe(1)
  })

  it('8 bis. avis saisi sans document : la plateforme établit l’avis PDF, téléchargeable par le doyen', async () => {
    const created = await organizer.post('/api/events').send(proposal(`${title} (sans PDF)`))
    const id = created.body.id
    const res = await labDirector.post(`/api/events/${id}/avis`).field('opinion', 'reserve').field('comment', 'Prévoir une salle plus grande pour les ateliers.')
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('attente_n2')
    expect(res.body.labOpinions[0]).toMatchObject({ opinion: 'reserve', fileName: expect.stringMatching(/^avis-directeur-.+\.pdf$/) })
    const file = await dean.get(`/api/events/${id}/avis/${res.body.labOpinions[0].id}/file`).buffer(true).parse(binary as never)
    expect(file.status).toBe(200)
    expect((file.body as Buffer).subarray(0, 5).toString('latin1')).toBe('%PDF-')
  })

  it('9. le directeur de laboratoire qui organise lui-même passe directement au doyen', async () => {
    const created = await labDirector.post('/api/events').send({ ...proposal(`${title} (directeur)`), responsible: 'Pr. Nabil Farah' })
    expect(created.status).toBe(201)
    expect(created.body.status).toBe('attente_n2')
  })
})
