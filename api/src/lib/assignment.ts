/**
 * CO-03 — affectation automatique des évaluateurs (fonction pure, testée unitairement).
 *  - N évaluateurs par soumission (configurable, 2 par défaut) ;
 *  - jamais un évaluateur de la même institution qu'un des auteurs, ni un auteur lui-même ;
 *  - charge équilibrée : on choisit toujours les évaluateurs les moins chargés de l'événement ;
 *  - si les règles ne permettent pas d'atteindre N, on le signale au lieu de les enfreindre.
 */
export interface Reviewer {
  userId: string
  email: string
  institutionId: string
  institutionName: string
}

export interface Paper {
  id: string
  number: string
  authorEmails: string[]
  institutionIds: string[]
  institutionNames: string[]
  assigned: string[] // évaluateurs déjà affectés
}

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export function conflictReason(r: Reviewer, p: Paper): string | null {
  if (p.authorEmails.map((e) => e.toLowerCase()).includes(r.email.toLowerCase())) return 'auteur de la soumission'
  if (p.institutionIds.includes(r.institutionId)) return 'même institution qu’un auteur'
  const inst = norm(r.institutionName)
  if (p.institutionNames.some((n) => norm(n) === inst || (inst.length > 6 && norm(n).includes(inst)))) return 'même institution qu’un auteur'
  return null
}

export function planAssignments(papers: Paper[], reviewers: Reviewer[], perPaper: number, initialLoad: Record<string, number> = {}) {
  const load: Record<string, number> = Object.fromEntries(reviewers.map((r) => [r.userId, initialLoad[r.userId] ?? 0]))
  const plan: Array<{ paperId: string; reviewerId: string }> = []
  const warnings: Array<{ paperId: string; number: string; missing: number }> = []
  // Les soumissions qui ont le moins de candidats passent d'abord (évite d'épuiser les seuls éligibles).
  const eligible = (p: Paper) => reviewers.filter((r) => !p.assigned.includes(r.userId) && !conflictReason(r, p))
  const ordered = [...papers].sort((a, b) => eligible(a).length - eligible(b).length || a.number.localeCompare(b.number))
  for (const p of ordered) {
    const need = perPaper - p.assigned.length
    if (need <= 0) continue
    const chosen = eligible(p)
      .sort((a, b) => load[a.userId] - load[b.userId] || a.userId.localeCompare(b.userId))
      .slice(0, need)
    for (const r of chosen) {
      plan.push({ paperId: p.id, reviewerId: r.userId })
      load[r.userId]++
    }
    if (chosen.length < need) warnings.push({ paperId: p.id, number: p.number, missing: need - chosen.length })
  }
  return { plan, warnings, load }
}

/** CO-05 — note globale sur 20 : chaque critère noté de 0 à 5, pondéré (poids en %). */
export function weightedTotal(scores: Array<{ value: number; weight: number }>) {
  const totalWeight = scores.reduce((s, x) => s + x.weight, 0) || 1
  const v = scores.reduce((s, x) => s + (x.value / 5) * x.weight, 0) / totalWeight
  return Math.round(v * 20 * 100) / 100
}
