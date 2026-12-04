import request from 'supertest'
import { createApp } from '../src/app.js'

export const app = createApp()
export const PASSWORD = 'demo1234'

export const ACCOUNTS = {
  organizer: 'a.bouzid@univ-annaba.dz',
  labDirector: 'n.farah@univ-annaba.dz',
  department: 'chef.info@univ-annaba.dz',
  dean: 'doyen.fsi@univ-annaba.dz',
  deanFs: 'doyen.fs@univ-annaba.dz',
  rectorate: 'rectorat@univ-annaba.dz',
  ats: 'ats@univ-annaba.dz',
  student: 'etudiant@univ-annaba.dz',
  president: 'k.benmerzoug@univ-annaba.dz',
  evaluator: 'r.hamdi@univ-annaba.dz',
  externalLyon: 's.laurent@univ-lyon1.fr',
  externalSfax: 'a.chaouch@usf.tn',
  author: 'w.mansouri@univ-guelma.dz',
  authorUsthb: 'l.kechiche@usthb.dz',
  admin: 'admin@univ-annaba.dz',
} as const

export type Agent = ReturnType<typeof request.agent>

/** Agent connecté (cookie conservé, en-tête CSRF ajouté). */
export async function login(email: string): Promise<Agent> {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').set('X-R6-Client', 'test').send({ email, password: PASSWORD })
  if (res.status !== 200) throw new Error(`Connexion impossible (${email}) : ${res.status} ${JSON.stringify(res.body)}`)
  agent.set('X-R6-Client', 'test')
  return agent
}

export const anon = () => request(app)
export const inDays = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)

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

import PDFDocument from 'pdfkit'

/** PDF de test avec métadonnées identifiantes (doivent disparaître de la copie anonymisée). */
export function makePdf(author = 'Walid Mansouri'): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ info: { Title: 'Article secret', Author: author, Subject: 'Université 8 Mai 1945 – Guelma', Keywords: 'confidentiel' } })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.text('Manuscrit anonyme.')
    doc.end()
  })
}

export const binaryParser = (res: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c: Buffer) => chunks.push(c))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

/** Crée un événement validé N2 + N3 et renvoie son identifiant. */
export async function approvedEvent(over: Record<string, unknown> = {}, organizerEmail: string = ACCOUNTS.organizer) {
  const org = await login(organizerEmail)
  const ev = (await org.post('/api/events').send(proposal(over))).body
  await org.post(`/api/events/${ev.id}/submit`)
  await (await login(ACCOUNTS.dean)).post(`/api/events/${ev.id}/validations`).send({ decision: 'APPROVED', opinion: 'Avis favorable du doyen.', scientificValue: 4 })
  await (await login(ACCOUNTS.rectorate)).post(`/api/events/${ev.id}/validations`).send({ decision: 'APPROVED', opinion: 'Budget validé par le rectorat.', budgetAllocated: 100000 })
  return { org, id: ev.id as string, slug: ev.slug as string, themes: ev.themes as Array<{ id: string; name: string }> }
}
