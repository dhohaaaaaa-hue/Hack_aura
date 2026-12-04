/**
 * CO-03 et CO-04 vérifiés sur TOUT le jeu de démonstration, et non sur un seul cas :
 * pour chaque évaluateur et chaque auteur, on appelle toutes les routes qui leur sont ouvertes
 * et on cherche dans le JSON brut (et dans le PDF servi) les identités qui doivent rester cachées.
 *
 * - Un évaluateur (non président) ne reçoit jamais nom, e-mail, affiliation ni identifiant d'un auteur,
 *   ni dans l'API ni dans le PDF, et n'ouvre pas une soumission qui ne lui est pas assignée.
 * - Un auteur ne reçoit jamais nom, e-mail ou identifiant d'un évaluateur, ni un commentaire confidentiel.
 * - Aucune affectation ne lie un évaluateur à une soumission de son institution, ni à la sienne.
 */
import { describe, expect, it } from 'vitest'
import type { Response } from 'supertest'
import { prisma } from '../src/common/prisma.js'
import { login } from './helpers.js'

const binary = (res: NodeJS.ReadableStream & { setEncoding: (e: string) => void; on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c?: Buffer) => chunks.push(c!))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}
const text = (r: Response) => (Buffer.isBuffer(r.body) ? r.body.toString('latin1') : JSON.stringify(r.body ?? '')) + JSON.stringify(r.headers)
const loginId = (u: { email: string | null; matricule: string | null }) => (u.matricule ?? u.email)!

function leaks(body: string, secrets: Set<string>) {
  return [...secrets].filter((s) => body.includes(s))
}

describe('CO-04 — double aveugle sur l’ensemble du jeu de démonstration', () => {
  it('aucun évaluateur ne reçoit de donnée d’auteur (API, URL signée, PDF) ni une soumission non assignée', async () => {
    const assignments = await prisma.evaluatorAssignment.findMany({
      include: {
        evaluator: { select: { id: true, email: true, matricule: true } },
        submission: { include: { authors: true, submitter: { select: { id: true, email: true, firstName: true, lastName: true } } } },
      },
    })
    expect(assignments.length).toBeGreaterThanOrEqual(12)
    const byEvaluator = new Map<string, typeof assignments>()
    for (const a of assignments) byEvaluator.set(a.evaluatorId, [...(byEvaluator.get(a.evaluatorId) ?? []), a])

    let checkedEvaluators = 0
    for (const list of byEvaluator.values()) {
      checkedEvaluators++
      const agent = await login(loginId(list[0].evaluator))
      const secrets = new Set<string>()
      for (const a of list) {
        for (const au of a.submission.authors) [au.fullName, au.email, au.affiliation].forEach((s) => s && secrets.add(s))
        const sub = a.submission.submitter
        ;[sub.id, sub.email, `${sub.firstName} ${sub.lastName}`].forEach((s) => s && secrets.add(s))
      }
      const responses: [string, Response][] = [['GET /submissions', await agent.get('/api/submissions?pageSize=100')]]
      for (const a of list) {
        const id = a.submissionId
        responses.push([`GET /submissions/${a.submission.number}`, await agent.get(`/api/submissions/${id}`)])
        responses.push(['report', await agent.get(`/api/submissions/${id}/report`)])
        responses.push(['eligible-evaluators', await agent.get(`/api/submissions/${id}/eligible-evaluators`)])
        const urlRes = await agent.get(`/api/submissions/${id}/file-url`)
        responses.push(['file-url', urlRes])
        if (urlRes.status === 200) {
          const pdf = await agent.get(new URL(urlRes.body.url, 'http://x').pathname).buffer(true).parse(binary as never)
          expect(pdf.status).toBe(200)
          responses.push([`PDF ${a.submission.number}`, pdf])
          expect(pdf.body.toString('latin1')).not.toMatch(/\/Author\s*\(/)
        }
      }
      responses.push(['notifications', await agent.get('/api/notifications')])
      for (const [label, r] of responses) expect(leaks(text(r), secrets), `${list[0].evaluator.email} ${label}`).toEqual([])

      // Soumission d'un événement où il siège, mais qui ne lui est pas assignée : refusée.
      const other = await prisma.submission.findFirst({
        where: { id: { notIn: list.map((a) => a.submissionId) }, eventId: { in: list.map((a) => a.submission.eventId) } },
      })
      if (other) expect((await agent.get(`/api/submissions/${other.id}`)).status).toBe(403)
    }
    expect(checkedEvaluators).toBeGreaterThanOrEqual(3)
  })

  it('aucun auteur ne reçoit l’identité d’un évaluateur ni un commentaire confidentiel', async () => {
    const submissions = await prisma.submission.findMany({
      where: { assignments: { some: {} } },
      include: {
        submitter: { select: { id: true, email: true, matricule: true } },
        assignments: { include: { evaluator: { select: { id: true, email: true, firstName: true, lastName: true } }, evaluation: true } },
      },
    })
    const bySubmitter = new Map<string, typeof submissions>()
    for (const s of submissions) bySubmitter.set(s.submitterId, [...(bySubmitter.get(s.submitterId) ?? []), s])
    expect(bySubmitter.size).toBeGreaterThanOrEqual(2)

    for (const list of bySubmitter.values()) {
      const agent = await login(loginId(list[0].submitter))
      const secrets = new Set<string>()
      for (const s of list)
        for (const a of s.assignments) {
          ;[a.evaluator.id, a.evaluator.email, `${a.evaluator.firstName} ${a.evaluator.lastName}`].forEach((x) => x && secrets.add(x))
          const conf = a.evaluation?.confidentialComments ?? ''
          if (conf.length > 8) secrets.add(conf.slice(0, 40))
        }
      const responses: [string, Response][] = [['GET /submissions', await agent.get('/api/submissions?pageSize=100')]]
      for (const s of list) {
        responses.push([`GET /submissions/${s.number}`, await agent.get(`/api/submissions/${s.id}`)])
        const report = await agent.get(`/api/submissions/${s.id}/report`).buffer(true).parse(binary as never)
        responses.push([`report ${s.number}`, report])
      }
      responses.push(['notifications', await agent.get('/api/notifications')])
      for (const [label, r] of responses) expect(leaks(text(r), secrets), `${list[0].submitter.email} ${label}`).toEqual([])
    }
  })
})

describe('CO-03 — conflits d’intérêts sur toutes les affectations', () => {
  it('aucun évaluateur n’évalue une soumission de sa propre institution, ni la sienne', async () => {
    const assignments = await prisma.evaluatorAssignment.findMany({
      include: { evaluator: { select: { id: true, institutionId: true } }, submission: { include: { authors: { select: { institutionId: true } } } } },
    })
    for (const a of assignments) {
      expect(a.evaluatorId).not.toBe(a.submission.submitterId)
      if (a.evaluator.institutionId) expect(a.submission.authors.map((x) => x.institutionId)).not.toContain(a.evaluator.institutionId)
    }
  })
})
