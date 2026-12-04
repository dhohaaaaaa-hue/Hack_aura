import { describe, expect, it } from 'vitest'
import { anonymizePdf, readPdfMetadata } from '../src/common/pdf.js'
import { conflictReason, planAssignment, type Candidate, type SubmissionForPlan } from '../src/modules/assignment.js'
import { parseBadgeCode } from '../src/modules/attendance.js'
import { luhnValid, outcomeForCard } from '../src/modules/payments.js'
import { weightedScore } from '../src/modules/submissions.js'
import { makePdf } from './helpers.js'

const reviewer = (id: string, institutionId: string, names: string[] = []): Candidate => ({ id, email: `${id}@x.dz`, institutionId, institutionNames: names, maxLoad: null })
const sub = (id: string, institutionIds: string[], extra: Partial<SubmissionForPlan> = {}): SubmissionForPlan => ({
  id,
  number: id.toUpperCase(),
  submitterId: `submitter-${id}`,
  authorEmails: [],
  authorInstitutionIds: institutionIds,
  authorAffiliations: [],
  coAuthorEmails: [],
  declaredConflicts: [],
  ...extra,
})

describe('Affectation automatique des évaluateurs', () => {
  const reviewers = [reviewer('r1', 'ubma'), reviewer('r2', 'ubma'), reviewer('r3', 'lyon'), reviewer('r4', 'sfax'), reviewer('r5', 'guelma')]

  it('affecte 2 évaluateurs par défaut, jamais de l’établissement des auteurs', () => {
    const { plan, warnings } = planAssignment([sub('s1', ['ubma'])], reviewers, 2, [])
    expect(plan).toHaveLength(2)
    expect(warnings).toHaveLength(0)
    for (const p of plan) expect(['r1', 'r2']).not.toContain(p.evaluatorId)
  })

  it('respecte un nombre configurable d’évaluateurs', () => {
    const { plan } = planAssignment([sub('s1', ['guelma'])], reviewers, 3, [])
    expect(plan).toHaveLength(3)
    expect(plan.map((p) => p.evaluatorId)).not.toContain('r5')
  })

  it('équilibre la charge entre évaluateurs', () => {
    const subs = Array.from({ length: 8 }, (_, i) => sub(`s${i}`, ['other']))
    const { plan } = planAssignment(subs, reviewers, 2, [])
    const load = new Map<string, number>()
    for (const p of plan) load.set(p.evaluatorId, (load.get(p.evaluatorId) ?? 0) + 1)
    const values = [...load.values()]
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1)
  })

  it('n’affecte jamais deux fois le même évaluateur à une soumission', () => {
    const existing = [{ submissionId: 's1', evaluatorId: 'r3', status: 'ASSIGNED' as const }]
    const { plan } = planAssignment([sub('s1', ['ubma'])], reviewers, 2, existing)
    expect(plan).toHaveLength(1)
    expect(plan[0].evaluatorId).toBe('r4')
  })

  it('signale l’insuffisance d’évaluateurs au lieu de violer les règles', () => {
    const few = [reviewer('r1', 'ubma'), reviewer('r3', 'lyon')]
    const { plan, warnings } = planAssignment([sub('s1', ['ubma'])], few, 2, [])
    expect(plan).toHaveLength(1)
    expect(plan[0].evaluatorId).toBe('r3')
    expect(warnings[0].message).toMatch(/1\/2/)
  })

  it('détecte les conflits d’intérêts : auteur, déposant, co-auteur, affiliation, déclaration', () => {
    const r = reviewer('rx', 'inst-x', ['ensia'])
    expect(conflictReason(sub('a', [], { authorEmails: ['rx@x.dz'] }), r)).toMatch(/auteur/)
    expect(conflictReason(sub('a', [], { submitterId: 'rx' }), r)).toMatch(/déposant/)
    expect(conflictReason(sub('a', [], { coAuthorEmails: ['rx@x.dz'] }), r)).toMatch(/co-auteur/)
    expect(conflictReason(sub('a', [], { authorAffiliations: ['lab ia ensia alger'] }), r)).toMatch(/établissement/)
    expect(conflictReason(sub('a', [], { declaredConflicts: ['rx'] }), r)).toMatch(/déclaré/)
    expect(conflictReason(sub('a', ['other']), r)).toBeNull()
  })

  it('n’affecte jamais quelqu’un qui voit les auteurs (président, organisateur, N4 du laboratoire)', () => {
    const chair = { ...reviewer('chair', 'lyon'), seesAuthors: true }
    expect(conflictReason(sub('a', ['guelma']), chair)).toMatch(/identité des auteurs/)
    const { plan } = planAssignment([sub('s1', ['guelma']), sub('s2', ['ubma'])], [chair, ...reviewers], 2, [])
    expect(plan.map((p) => p.evaluatorId)).not.toContain('chair')
  })

  it('ignore les affectations déclinées dans la charge mais ne réaffecte pas l’évaluateur', () => {
    const existing = [{ submissionId: 's1', evaluatorId: 'r3', status: 'DECLINED' as const }]
    const { plan } = planAssignment([sub('s1', ['ubma'])], reviewers, 2, existing)
    expect(plan.map((p) => p.evaluatorId).sort()).toEqual(['r4', 'r5'])
  })
})

describe('Note pondérée', () => {
  it('calcule une note sur 20 selon les poids', () => {
    expect(weightedScore([{ weight: 50, maxScore: 5, score: 5 }, { weight: 50, maxScore: 5, score: 0 }])).toBe(10)
    expect(weightedScore([{ weight: 30, maxScore: 5, score: 4 }, { weight: 25, maxScore: 5, score: 3 }, { weight: 30, maxScore: 5, score: 5 }, { weight: 15, maxScore: 5, score: 2 }])).toBeCloseTo(15, 2)
  })
})

describe('Passerelle simulée', () => {
  it('valide les numéros de carte (Luhn) et détermine l’issue', () => {
    expect(luhnValid('4242 4242 4242 4242')).toBe(true)
    expect(luhnValid('4242 4242 4242 4241')).toBe(false)
    expect(outcomeForCard('4000 0000 0000 0002')).toBe('failure')
    expect(outcomeForCard('4000 0000 0000 0119')).toBe('pending')
    expect(outcomeForCard('4242 4242 4242 4242')).toBe('success')
  })
})

describe('QR des badges', () => {
  it('décode les différents formats', () => {
    expect(parseBadgeCode('R6B:abc123').token).toBe('abc123')
    expect(parseBadgeCode('http://x/espace/presence?badge=zz').token).toBe('zz')
    expect(parseBadgeCode('ciia-AB12CD').badgeNumber).toBe('CIIA-AB12CD')
  })
})

describe('Anonymisation des PDF', () => {
  it('supprime auteur, sujet, mots-clés et métadonnées XMP', async () => {
    const pdf = await makePdf({ title: 'Mon article — Dupont et al.', author: 'Jean Dupont' })
    const before = await readPdfMetadata(pdf)
    expect(before.author).toBe('Jean Dupont')
    const anon = await anonymizePdf(pdf, 'Manuscrit')
    const meta = await readPdfMetadata(anon)
    expect(meta.author ?? '').toBe('')
    expect(meta.subject ?? '').toBe('')
    expect(meta.keywords ?? '').toBe('')
    expect(meta.title).toBe('Manuscrit')
    expect(meta.hasXmp).toBe(false)
    expect(anon.toString('latin1')).not.toContain('Dupont')
  })
})
