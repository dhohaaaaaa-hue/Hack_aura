import PDFDocument from 'pdfkit'
import request from 'supertest'
import { createApp } from '../src/app.js'

export const app = createApp()
export const PASSWORD = 'demo1234'

export const ACCOUNTS = {
  organizer: 'a.bouzid@univ-annaba.dz',
  labDirector: 'n.farah@univ-annaba.dz',
  deptHead: 'chef.info@univ-annaba.dz',
  dean: 'doyen.fsi@univ-annaba.dz',
  deanFs: 'doyen.fs@univ-annaba.dz',
  rectorate: 'vrpg@univ-annaba.dz',
  ats: 'n.belaid@univ-annaba.dz',
  president: 'k.benmerzoug@univ-annaba.dz',
  evaluator: 'r.hamdi@univ-annaba.dz',
  mansouri: 'l.mansouri@univ-annaba.dz',
  laurent: 's.laurent@univ-lyon.fr',
  chaouch: 'a.chaouch@usf.tn',
  author: 'w.mansouri@univ-guelma.dz',
  authorUsthb: 'l.kechiche@usthb.dz',
  /** Étudiant : connexion par matricule */
  participant: '202300471826',
} as const

/** Agent HTTP authentifié (cookie de session conservé, en-tête CSRF ajouté). */
export async function login(identifier: string, role?: string) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').send({ identifier, password: PASSWORD, role })
  if (res.status !== 200) throw new Error(`Connexion impossible pour ${identifier} : ${res.status} ${JSON.stringify(res.body)}`)
  agent.set('X-R6-Client', 'test')
  return agent
}

export const anon = () => request(app)

export function makePdf(opts: { title: string; author?: string; text?: string }): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ info: { Title: opts.title, Author: opts.author ?? 'Secret Author', Subject: 'Université secrète', Keywords: 'confidentiel' } })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.text(opts.text ?? 'Manuscrit anonyme de test.')
    doc.end()
  })
}

export const today = () => new Date().toISOString().slice(0, 10)
export const inDays = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)

/** Avance la fin d'une manifestation dans le passé (simule « après la clôture » sans attendre). */
export async function endEventNow(eventId: string) {
  const { prisma } = await import('../src/common/prisma.js')
  const yesterday = new Date(Date.now() - 86400_000)
  yesterday.setUTCHours(0, 0, 0, 0)
  await prisma.event.update({ where: { id: eventId }, data: { startDate: yesterday, endDate: yesterday, endTime: '00:00' } })
}
