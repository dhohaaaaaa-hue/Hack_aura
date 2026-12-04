/**
 * M3 — Affectation automatique des évaluateurs.
 *
 * Règles (dans cet ordre) :
 *  1. Éligibles : membres du comité de la manifestation marqués « évaluateur ». Sont exclus ceux qui voient
 *     l'identité des auteurs, car ils ne peuvent pas évaluer en aveugle : président du comité, organisateur,
 *     directeur du laboratoire organisateur (mêmes droits que l'organisateur) et administrateur.
 *  2. Exclusion des évaluateurs appartenant à l'établissement d'un des auteurs (ou du déposant).
 *  3. Conflits d'intérêts : évaluateur auteur / déposant, co-auteur d'un des auteurs dans la même manifestation,
 *     conflit déclaré (table ConflictOfInterest), assignation précédemment déclinée.
 *  4. Équilibrage : on choisit toujours l'évaluateur le moins chargé (puis plafond maxLoad).
 *  5. Jamais deux fois le même évaluateur pour une soumission (contrainte unique en base).
 *  6. Chaque assignation est enregistrée (méthode AUTO, journal d'audit, notification).
 *  Si le nombre d'évaluateurs sans conflit est insuffisant, l'algorithme N'ENFREINT PAS les règles :
 *  il affecte ceux qui sont disponibles et renvoie un avertissement explicite.
 */
import { fullName } from '../common/auth.js'
import { audit } from '../common/audit.js'
import { notify } from '../common/notify.js'
import { prisma } from '../common/prisma.js'

export interface Candidate {
  id: string
  email: string
  institutionId: string | null
  institutionNames: string[] // nom + sigle de l'établissement, normalisés
  maxLoad: number | null
  /** Voit les auteurs de la manifestation (président, organisateur, directeur du laboratoire, administrateur). */
  seesAuthors?: boolean
}

export interface SubmissionForPlan {
  id: string
  number: string
  submitterId: string
  authorEmails: string[]
  authorInstitutionIds: string[]
  authorAffiliations: string[] // normalisées
  coAuthorEmails: string[] // co-auteurs des auteurs dans d'autres soumissions de la manifestation
  declaredConflicts: string[] // ids d'utilisateurs
}

export interface ExistingAssignment {
  submissionId: string
  evaluatorId: string
  status: 'ASSIGNED' | 'SUBMITTED' | 'DECLINED'
}

export const normalise = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const LABELS = 'ABCDEFGHIJKLMNOP'

/** Raison d'exclusion (ou null si l'évaluateur est éligible pour cette soumission). */
export function conflictReason(s: SubmissionForPlan, r: Candidate): string | null {
  if (r.seesAuthors) return 'voit l’identité des auteurs (président, organisateur ou direction du laboratoire)'
  if (r.id === s.submitterId) return 'déposant de la soumission'
  const email = r.email.toLowerCase()
  if (s.authorEmails.includes(email)) return 'auteur de la soumission'
  if (r.institutionId && s.authorInstitutionIds.includes(r.institutionId)) return 'même établissement qu’un auteur'
  if (r.institutionNames.some((n) => n.length >= 3 && s.authorAffiliations.some((a) => ` ${a} `.includes(` ${n} `)))) {
    return 'même établissement qu’un auteur (affiliation)'
  }
  if (s.coAuthorEmails.includes(email)) return 'co-auteur d’un des auteurs'
  if (s.declaredConflicts.includes(r.id)) return 'conflit d’intérêts déclaré'
  return null
}

/** Calcul pur (testable) du plan d'affectation. */
export function planAssignment(subs: SubmissionForPlan[], reviewers: Candidate[], perSubmission: number, existing: ExistingAssignment[]) {
  const load = new Map(reviewers.map((r) => [r.id, 0]))
  for (const e of existing) if (e.status !== 'DECLINED' && load.has(e.evaluatorId)) load.set(e.evaluatorId, load.get(e.evaluatorId)! + 1)
  const usedLabels = new Map<string, Set<string>>()

  const eligible = (s: SubmissionForPlan) =>
    reviewers.filter(
      (r) =>
        conflictReason(s, r) === null &&
        // déjà assigné (y compris décliné) : jamais deux fois
        !existing.some((e) => e.submissionId === s.id && e.evaluatorId === r.id),
    )

  // Les soumissions les plus contraintes d'abord (moins de candidats éligibles).
  const ordered = [...subs].sort((a, b) => eligible(a).length - eligible(b).length || a.number.localeCompare(b.number))
  const plan: Array<{ submissionId: string; evaluatorId: string }> = []
  const warnings: Array<{ submissionId: string; number: string; assigned: number; required: number; message: string }> = []

  for (const s of ordered) {
    const active = existing.filter((e) => e.submissionId === s.id && e.status !== 'DECLINED').length
    const needed = perSubmission - active
    if (needed <= 0) continue
    const pool = eligible(s)
      .filter((r) => r.maxLoad == null || load.get(r.id)! < r.maxLoad)
      .sort((a, b) => load.get(a.id)! - load.get(b.id)! || a.id.localeCompare(b.id))
    const chosen = pool.slice(0, needed)
    for (const r of chosen) {
      load.set(r.id, load.get(r.id)! + 1)
      plan.push({ submissionId: s.id, evaluatorId: r.id })
    }
    if (chosen.length < needed) {
      warnings.push({
        submissionId: s.id,
        number: s.number,
        assigned: active + chosen.length,
        required: perSubmission,
        message: `${s.number} : seulement ${active + chosen.length}/${perSubmission} évaluateur(s) sans conflit d’intérêts disponible(s). Ajoutez des membres au comité.`,
      })
    }
  }
  void usedLabels
  return { plan, warnings, load: Object.fromEntries(load) }
}

export function nextLabel(taken: string[]) {
  for (const l of LABELS) {
    const label = `Évaluateur ${l}`
    if (!taken.includes(label)) return label
  }
  return `Évaluateur ${taken.length + 1}`
}

/** Charge les données nécessaires depuis la base. */
export async function loadPlanningData(eventId: string, submissionIds?: string[]) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } })
  const members = await prisma.committeeMember.findMany({
    where: { eventId, isEvaluator: true },
    include: { user: { include: { institution: true } } },
  })
  // Personnes qui gèrent la manifestation et voient donc les auteurs (voir canManageEvent).
  const managerRoles = await prisma.userRole.findMany({
    where: {
      userId: { in: members.map((m) => m.userId) },
      OR: [{ role: 'ADMIN' }, ...(ev.laboratoryId ? [{ role: 'LAB_DIRECTOR' as const, laboratoryId: ev.laboratoryId }] : [])],
    },
    select: { userId: true },
  })
  const managers = new Set([ev.organizerId, ...managerRoles.map((r) => r.userId)])
  const reviewers: Candidate[] = members
    .filter((m) => m.user.isActive)
    .map((m) => ({
      seesAuthors: m.role === 'PRESIDENT' || managers.has(m.userId),
      id: m.userId,
      email: (m.user.email ?? '').toLowerCase(),
      institutionId: m.user.institutionId,
      institutionNames: [m.user.institution?.name, m.user.institution?.acronym].filter(Boolean).map((n) => normalise(n!)),
      maxLoad: m.maxLoad,
    }))

  const all = await prisma.submission.findMany({
    where: { eventId, status: { notIn: ['WITHDRAWN'] } },
    include: { authors: true, conflicts: true, submitter: true },
  })
  const target = all.filter(
    (s) => (submissionIds ? submissionIds.includes(s.id) : true) && ['SUBMITTED', 'UNDER_REVIEW'].includes(s.status),
  )
  // Graphe de co-autorat dans la manifestation
  const coAuthors = new Map<string, Set<string>>()
  for (const s of all) {
    const emails = s.authors.map((a) => a.email.toLowerCase())
    for (const e of emails) {
      if (!coAuthors.has(e)) coAuthors.set(e, new Set())
      for (const o of emails) if (o !== e) coAuthors.get(e)!.add(o)
    }
  }
  const subs: SubmissionForPlan[] = target.map((s) => {
    const emails = [...new Set([...s.authors.map((a) => a.email.toLowerCase()), ...(s.submitter.email ? [s.submitter.email.toLowerCase()] : [])])].filter(Boolean)
    return {
      id: s.id,
      number: s.number,
      submitterId: s.submitterId,
      authorEmails: emails,
      authorInstitutionIds: [...new Set([...s.authors.map((a) => a.institutionId), s.submitter.institutionId].filter((x): x is string => !!x))],
      authorAffiliations: s.authors.map((a) => normalise(a.affiliation)),
      coAuthorEmails: [...new Set(emails.flatMap((e) => [...(coAuthors.get(e) ?? [])]))].filter((e) => !emails.includes(e)),
      declaredConflicts: s.conflicts.map((c) => c.userId),
    }
  })
  const existing = await prisma.evaluatorAssignment.findMany({
    where: { submission: { eventId } },
    select: { submissionId: true, evaluatorId: true, status: true },
  })
  return { ev, reviewers, subs, existing }
}

/** Exécute l'affectation automatique et persiste le résultat. */
export async function autoAssign(eventId: string, actorId: string | null, submissionIds?: string[]) {
  const { ev, reviewers, subs, existing } = await loadPlanningData(eventId, submissionIds)
  const { plan, warnings } = planAssignment(subs, reviewers, ev.reviewersPerSubmission, existing)

  const created = await prisma.$transaction(async (tx) => {
    const out: Array<{ id: string; submissionId: string; evaluatorId: string; anonLabel: string }> = []
    for (const p of plan) {
      const taken = (await tx.evaluatorAssignment.findMany({ where: { submissionId: p.submissionId }, select: { anonLabel: true } })).map((a) => a.anonLabel)
      const a = await tx.evaluatorAssignment.create({
        data: { submissionId: p.submissionId, evaluatorId: p.evaluatorId, anonLabel: nextLabel(taken), method: 'AUTO', dueAt: ev.reviewDeadline },
      })
      out.push(a)
    }
    const touched = [...new Set(plan.map((p) => p.submissionId))]
    if (touched.length) await tx.submission.updateMany({ where: { id: { in: touched }, status: 'SUBMITTED' }, data: { status: 'UNDER_REVIEW' } })
    for (const a of out) {
      await audit({ actorId, action: 'assignment.auto', entity: 'submission', entityId: a.submissionId, metadata: { evaluatorId: a.evaluatorId, label: a.anonLabel } }, tx)
    }
    if (warnings.length) {
      await audit({ actorId, action: 'assignment.insufficient', entity: 'event', entityId: eventId, metadata: { warnings: warnings.map((w) => w.message) } }, tx)
    }
    return out
  })

  // Notifications (après validation de la transaction)
  const perEvaluator = new Map<string, number>()
  for (const a of created) perEvaluator.set(a.evaluatorId, (perEvaluator.get(a.evaluatorId) ?? 0) + 1)
  for (const [evaluatorId, count] of perEvaluator) {
    await notify({
      userId: evaluatorId,
      type: 'assignment.created',
      title: `${count} communication(s) à évaluer — ${ev.title}`,
      body: `${count} soumission(s) anonymisée(s) vous ont été assignée(s) en double aveugle.${ev.reviewDeadline ? ` Date limite : ${ev.reviewDeadline.toISOString().slice(0, 10)}.` : ''}`,
      href: '/espace/evaluations',
    })
  }
  if (warnings.length) {
    const president = await prisma.committeeMember.findFirst({ where: { eventId, role: 'PRESIDENT' } })
    for (const uid of new Set([president?.userId, ev.organizerId].filter((x): x is string => !!x))) {
      await notify({
        userId: uid,
        type: 'assignment.insufficient',
        title: 'Affectation incomplète : évaluateurs insuffisants',
        body: warnings.map((w) => w.message).join('\n'),
        href: '/espace/comite',
      })
    }
  }
  return { created: created.length, assignments: created, warnings }
}

/** Liste des évaluateurs avec leur éligibilité pour une soumission (affectation manuelle). */
export async function eligibilityFor(submissionId: string) {
  const s = await prisma.submission.findUniqueOrThrow({ where: { id: submissionId } })
  const { reviewers, subs, existing } = await loadPlanningData(s.eventId)
  const allSubs = subs.find((x) => x.id === submissionId)
  const users = await prisma.user.findMany({ where: { id: { in: reviewers.map((r) => r.id) } }, include: { institution: true } })
  const load = (id: string) => existing.filter((e) => e.evaluatorId === id && e.status !== 'DECLINED').length
  return reviewers.map((r) => {
    const u = users.find((x) => x.id === r.id)!
    const already = existing.find((e) => e.submissionId === submissionId && e.evaluatorId === r.id)
    return {
      userId: r.id,
      name: fullName(u),
      institution: u.institution?.name ?? '',
      load: load(r.id),
      eligible: !!allSubs && !already && conflictReason(allSubs, r) === null,
      reason: already ? 'déjà assigné' : allSubs ? conflictReason(allSubs, r) : 'soumission close',
    }
  })
}
