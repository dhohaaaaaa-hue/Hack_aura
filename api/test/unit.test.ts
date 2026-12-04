import { describe, expect, it } from 'vitest'
import { conflictReason, planAssignments, weightedTotal, type Paper, type Reviewer } from '../src/lib/assignment.js'
import { signFile, verifyFile } from '../src/lib/storage.js'

const R = (id: string, inst: string): Reviewer => ({ userId: id, email: `${id}@x.org`, institutionId: inst, institutionName: inst })
const P = (id: string, insts: string[], assigned: string[] = []): Paper => ({ id, number: id, authorEmails: [`auteur.${id}@y.org`], institutionIds: insts, institutionNames: insts, assigned })

describe('CO-03 — affectation automatique', () => {
  const reviewers = [R('a', 'UBMA'), R('b', 'UBMA'), R('c', 'LYON'), R('d', 'SFAX'), R('e', 'USTHB')]

  it('2 évaluateurs par défaut, jamais de l’institution des auteurs', () => {
    const { plan, warnings } = planAssignments([P('p1', ['UBMA']), P('p2', ['USTHB', 'GUELMA'])], reviewers, 2)
    expect(warnings).toEqual([])
    for (const x of plan) {
      const paper = x.paperId === 'p1' ? ['UBMA'] : ['USTHB', 'GUELMA']
      expect(paper).not.toContain(reviewers.find((r) => r.userId === x.reviewerId)!.institutionId)
    }
    expect(plan.filter((x) => x.paperId === 'p1')).toHaveLength(2)
  })

  it('nombre d’évaluateurs configurable', () => {
    expect(planAssignments([P('p1', ['GUELMA'])], reviewers, 3).plan).toHaveLength(3)
    expect(planAssignments([P('p1', ['GUELMA'])], reviewers, 1).plan).toHaveLength(1)
  })

  it('équilibre la charge (écart maximal de 1)', () => {
    const papers = Array.from({ length: 12 }, (_, i) => P(`p${String(i).padStart(2, '0')}`, [['UBMA', 'USTHB', 'GUELMA'][i % 3]]))
    const { load, warnings } = planAssignments(papers, reviewers, 2)
    expect(warnings).toEqual([])
    const values = Object.values(load)
    expect(values.reduce((a, b) => a + b, 0)).toBe(24)
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1)
  })

  it('tient compte des affectations existantes et n’affecte jamais deux fois', () => {
    const { plan } = planAssignments([P('p1', ['GUELMA'], ['c'])], reviewers, 2)
    expect(plan).toHaveLength(1)
    expect(plan[0].reviewerId).not.toBe('c')
  })

  it('signale l’insuffisance au lieu d’enfreindre la règle', () => {
    const { plan, warnings } = planAssignments([P('p1', ['UBMA', 'LYON', 'SFAX'])], reviewers, 2)
    expect(plan.map((x) => x.reviewerId)).toEqual(['e'])
    expect(warnings).toEqual([{ paperId: 'p1', number: 'p1', missing: 1 }])
  })

  it('conflits : auteur lui-même, institution par identifiant ou par nom', () => {
    const r = { userId: 'x', email: 'X@x.org', institutionId: 'i1', institutionName: 'Université Badji Mokhtar – Annaba' }
    expect(conflictReason(r, { ...P('p', []), authorEmails: ['x@x.org'] })).toBe('auteur de la soumission')
    expect(conflictReason(r, P('p', ['i1']))).toBe('même institution qu’un auteur')
    expect(conflictReason(r, { ...P('p', []), institutionNames: ['universite badji mokhtar annaba'] })).toBe('même institution qu’un auteur')
    expect(conflictReason(r, { ...P('p', []), institutionNames: ['USTHB'] })).toBeNull()
  })
})

describe('CO-05 — note globale pondérée', () => {
  it('sur 20, selon les poids', () => {
    expect(weightedTotal([{ value: 5, weight: 30 }, { value: 5, weight: 70 }])).toBe(20)
    expect(weightedTotal([{ value: 4, weight: 30 }, { value: 2, weight: 30 }, { value: 5, weight: 20 }, { value: 3, weight: 20 }])).toBe(13.6)
  })
})

describe('§ 7 — URL signées et temporaires', () => {
  it('opaques, expirent, résistent à la falsification', () => {
    const { url } = signFile('submissions/secret-path.pdf', 'a.pdf', 60)
    const token = url.replace('/api/files/', '')
    expect(token).not.toContain('secret')
    expect(verifyFile(token)).toEqual({ storageKey: 'submissions/secret-path.pdf', name: 'a.pdf' })
    expect(verifyFile(token, Date.now() + 61_000)).toBeNull()
    expect(verifyFile(token.slice(0, -2) + 'xx')).toBeNull()
    expect(verifyFile('abc.def')).toBeNull()
  })
})
