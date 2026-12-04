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
