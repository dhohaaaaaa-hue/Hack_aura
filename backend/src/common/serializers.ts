import { feeBounds, PRICE_STEP } from './pricing.js'
import { eventEndsAt, eventHasEnded } from './event-time.js'
/**
 * Adaptateurs base de données → modèles du frontend (frontend/lib/types.ts).
 * Les énumérations anglaises de la base sont converties vers les valeurs françaises de l'interface.
 * Ces fonctions sont le SEUL endroit où les objets Prisma deviennent des réponses d'API :
 * la confidentialité (double aveugle, données personnelles) est appliquée ici.
 */
import type {
  EventStatus,
  EventType,
  ParticipantCategory,
  Prisma,
  Recommendation,
  RegistrationStatus,
  SubmissionStatus,
  ValidationAction,
  ValidationLevel,
} from '../generated/prisma/client.js'
import { fullName } from './auth.js'

export const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined)
export const num = (d: Prisma.Decimal | number | null | undefined) => (d == null ? undefined : Number(d))

// ─────────── Énumérations ───────────

export const eventTypeLabel: Record<EventType, string> = {
  INTERNATIONAL_CONFERENCE: 'Conférence internationale',
  NATIONAL_CONFERENCE: 'Conférence nationale',
  STUDY_DAY: 'Journée d’étude',
  WORKSHOP: 'Workshop',
  SEMINAR: 'Séminaire',
  SYMPOSIUM: 'Symposium',
  COMPETITION: 'Compétition scientifique',
}
export const eventTypeFromLabel = Object.fromEntries(Object.entries(eventTypeLabel).map(([k, v]) => [v, k])) as Record<
  string,
  EventType
>

export const eventStatusUi: Record<EventStatus, string> = {
  DRAFT: 'brouillon',
  PENDING_LAB_OPINION: 'attente_avis',
  PENDING_N2: 'attente_n2',
  PENDING_N3: 'attente_n3',
  APPROVED: 'validee',
  REJECTED: 'refusee',
  CHANGES_REQUESTED: 'a_corriger',
}

/** Libellés des états du dossier, tels qu'affichés à l'organisateur et sur la fiche PDF. */
export const eventStatusLabel: Record<EventStatus, string> = {
  DRAFT: 'Brouillon',
  PENDING_LAB_OPINION: 'Soumise — en attente de l’avis du directeur de laboratoire',
  PENDING_N2: 'En attente de la décision du doyen',
  PENDING_N3: 'En attente du rectorat',
  APPROVED: 'Validée et publiée',
  REJECTED: 'Refusée',
  CHANGES_REQUESTED: 'À corriger',
}

export const categoryUi: Record<ParticipantCategory, string> = {
  PRESENTER: 'communicant',
  LISTENER: 'auditeur',
  STUDENT: 'etudiant',
  STAFF: 'personnel',
}
export const categoryFromUi = Object.fromEntries(Object.entries(categoryUi).map(([k, v]) => [v, k])) as Record<
  string,
  ParticipantCategory
>
export const categoryLabel: Record<ParticipantCategory, string> = {
  PRESENTER: 'Communicant',
  LISTENER: 'Auditeur',
  STUDENT: 'Étudiant',
  STAFF: 'Personnel universitaire',
}

export const submissionStatusUi: Record<SubmissionStatus, string> = {
  SUBMITTED: 'soumis',
  UNDER_REVIEW: 'en_evaluation',
  ACCEPTED: 'accepte',
  MINOR_REVISION: 'accepte_reserve',
  REVISED: 'revise',
  REJECTED: 'refuse',
  WITHDRAWN: 'retire',
}

export const recommendationUi: Record<Recommendation, string> = {
  ACCEPT: 'accepte',
  MINOR_REVISION: 'accepte_reserve',
  REJECT: 'refuse',
}
export const recommendationFromUi: Record<string, Recommendation> = {
  accepte: 'ACCEPT',
  accepte_reserve: 'MINOR_REVISION',
  refuse: 'REJECT',
}

export const levelUi: Record<ValidationLevel, string> = {
  ORGANIZER: 'Organisateur',
  N1_DEPARTMENT: 'Chef de département',
  N4_LAB: 'Directeur de laboratoire',
  N2_FACULTY: 'Doyen',
  N3_RECTORATE: 'Rectorat',
}
export const avisUi = { FAVORABLE: 'favorable', RESERVE: 'reserve', DEFAVORABLE: 'defavorable' } as const
export const avisLabel = { FAVORABLE: 'Avis favorable', RESERVE: 'Avis favorable avec réserves', DEFAVORABLE: 'Avis défavorable' } as const

export const actionUi: Record<ValidationAction, string> = {
  CREATE: 'Création',
  UPDATE: 'Modification',
  SUBMIT: 'Soumission',
  APPROVE: 'Validation',
  REJECT: 'Refus',
  REQUEST_CHANGES: 'Demande de correction',
  OPINION: 'Avis',
}

export function registrationStatusUi(status: RegistrationStatus, paid: boolean) {
  if (status === 'CANCELLED') return 'annulee'
  if (status === 'PENDING_PAYMENT') return 'paiement_attente'
  return paid ? 'payee' : 'confirmee'
}

export const providerLabel = {
  CIB: 'Carte CIB (simulation SATIM)',
  EDAHABIA: 'Carte Edahabia (simulation Algérie Poste)',
  SATIM: 'Passerelle SATIM (simulation)',
} as const

// ─────────── Manifestations ───────────

export const eventInclude = {
  themes: { orderBy: { position: 'asc' } },
  fees: true,
  laboratory: true,
  faculty: true,
  department: true,
  organizer: { select: { id: true, firstName: true, lastName: true, title: true } },
  validations: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { firstName: true, lastName: true, title: true } } } },
  committee: {
    include: { user: { select: { id: true, firstName: true, lastName: true, title: true, institution: { select: { name: true, acronym: true } } } } },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  },
  criteria: { orderBy: { position: 'asc' } },
  attachments: { select: { id: true, name: true }, orderBy: { createdAt: 'asc' } },
  avis: {
    orderBy: { createdAt: 'asc' },
    include: { author: { select: { firstName: true, lastName: true, title: true } }, file: { select: { originalName: true, size: true } } },
  },
  _count: { select: { registrations: { where: { status: { not: 'CANCELLED' } } }, submissions: true } },
} satisfies Prisma.EventInclude

export type EventWithAll = Prisma.EventGetPayload<{ include: typeof eventInclude }>

export function committeeLine(m: EventWithAll['committee'][number]) {
  const inst = m.user.institution?.acronym ?? m.user.institution?.name
  const name = fullName(m.user)
  return `${name}${inst ? ` (${inst})` : ''}${m.role === 'PRESIDENT' ? ' – Président(e)' : ''}${m.isExternal ? ' – membre externe' : ''}`
}

export function isCfpOpen(ev: { cfpPublished: boolean; submissionOpenAt: Date | null; submissionDeadline: Date | null; status: EventStatus }, now = new Date()) {
  if (ev.status !== 'APPROVED' || !ev.cfpPublished || !ev.submissionDeadline) return false
  if (ev.submissionOpenAt && now < ev.submissionOpenAt) return false
  return now <= endOfDay(ev.submissionDeadline)
}

/** Les échéances (type Date) s'entendent jusqu'à 23:59:59 le jour indiqué. */
export function endOfDay(d: Date) {
  const e = new Date(d)
  e.setUTCHours(23, 59, 59, 999)
  return e
}

export function serializeEvent(ev: EventWithAll, opts: { admin: boolean; permissions?: Record<string, boolean> } = { admin: false }) {
  const fees = Object.fromEntries(
    (['PRESENTER', 'LISTENER', 'STUDENT', 'STAFF'] as const).map((c) => [categoryUi[c], num(ev.fees.find((f) => f.category === c)?.amount) ?? 0]),
  )
  const lab = ev.laboratory ? `${ev.laboratory.name} (${ev.laboratory.acronym})` : (ev.laboratoryOther ?? '')
  const base = {
    id: ev.id,
    slug: ev.slug,
    title: ev.title,
    titleEn: ev.titleEn ?? undefined,
    type: eventTypeLabel[ev.type],
    description: ev.description,
    descriptionEn: ev.descriptionEn ?? undefined,
    objectives: ev.objectives,
    themes: ev.themes.map((t) => t.name),
    themesEn: ev.themes.map((t) => t.nameEn ?? t.name),
    themeOptions: ev.themes.map((t) => ({ id: t.id, name: t.name, nameEn: t.nameEn ?? undefined })),
    laboratory: lab,
    laboratoryId: ev.laboratoryId ?? undefined,
    laboratoryOther: ev.laboratoryOther ?? undefined,
    endTime: ev.endTime,
    timezone: ev.timezone,
    faculty: ev.faculty.name,
    facultyId: ev.facultyId,
    department: ev.department?.name,
    departmentId: ev.departmentId ?? undefined,
    responsible: ev.responsibleName,
    startDate: day(ev.startDate)!,
    endDate: day(ev.endDate)!,
    location: ev.location,
    isInternational: ev.isInternational,
    submissionDeadline: day(ev.submissionDeadline) ?? '',
    submissionOpenAt: day(ev.submissionOpenAt),
    reviewDeadline: day(ev.reviewDeadline),
    notificationDate: day(ev.notificationDate),
    registrationDeadline: day(ev.registrationDeadline),
    status: eventStatusUi[ev.status],
    publishedAt: ev.publishedAt?.toISOString(),
    cover: ev.cover ?? '/images/hero-conference.jpg',
    scientificCommittee: ev.committee.map(committeeLine),
    committeeMembers: ev.committee.map((m) => ({
      name: fullName(m.user),
      institution: m.user.institution?.name ?? '',
      role: m.role === 'PRESIDENT' ? 'president' : 'membre',
      isExternal: m.isExternal,
    })),
    organizingCommittee: ev.organizingCommittee,
    program: ev.program as unknown[],
    speakers: ev.speakers as unknown[],
    contactEmail: ev.contactEmail,
    fees,
    feeBounds: Object.fromEntries(
      ev.fees.map((f) => {
        const b = feeBounds(f)
        return [categoryUi[f.category], { base: b.base, min: b.min, max: b.max, step: PRICE_STEP, negotiable: b.negotiable }]
      }),
    ),
    cfp: {
      published: ev.cfpPublished,
      isOpen: isCfpOpen(ev),
      openAt: day(ev.submissionOpenAt),
      deadline: day(ev.submissionDeadline),
      acceptedFormats: ev.acceptedFormats,
      maxFileSizeMb: ev.maxFileSizeMb,
      instructions: ev.submissionInstructions ?? '',
      reviewersPerSubmission: ev.reviewersPerSubmission,
    },
    criteria: ev.criteria.map((c) => ({ key: c.key, label: c.label, weight: Number(c.weight), maxScore: c.maxScore })),
    participantsCount: ev._count.registrations,
    papersCount: ev._count.submissions,
  }
  if (!opts.admin) {
    // Page publique : ni budget, ni historique interne, ni documents administratifs.
    return { ...base, budget: 0, documents: [], history: [], permissions: opts.permissions ?? {} }
  }
  return {
    ...base,
    budget: num(ev.budgetRequested) ?? 0,
    budgetAllocated: num(ev.budgetAllocated),
    budgetCode: ev.budgetCode ?? undefined,
    resourcesNote: ev.resourcesNote ?? undefined,
    budgetLines: (Array.isArray(ev.budgetLines) ? ev.budgetLines : []) as Array<{ category: string; label: string; amount: number }>,
    submittedAt: ev.submittedAt?.toISOString(),
    rejectionReason:
      ev.status === 'REJECTED' || ev.status === 'CHANGES_REQUESTED'
        ? ([...ev.validations].reverse().find((v) => v.action === 'REJECT' || v.action === 'REQUEST_CHANGES')?.comment ?? undefined)
        : undefined,
    documents: ev.attachments.map((d) => d.name),
    attachments: ev.attachments,
    organizerId: ev.organizerId,
    organizerName: fullName(ev.organizer),
    facultyName: ev.faculty.name,
    departmentName: ev.department?.name,
    // Avis officiel du directeur de laboratoire (document distinct de la proposition et des pièces jointes)
    labOpinions: ev.avis.map((a) => ({
      id: a.id,
      opinion: avisUi[a.opinion as keyof typeof avisUi] ?? 'favorable',
      label: avisLabel[a.opinion as keyof typeof avisLabel] ?? a.opinion,
      comment: a.comment ?? undefined,
      author: fullName(a.author),
      timestamp: a.createdAt.toISOString(),
      fileName: a.file.originalName,
      fileSize: a.file.size,
    })),
    history: ev.validations.map((v) => ({
      id: v.id,
      date: day(v.createdAt)!,
      timestamp: v.createdAt.toISOString(),
      actor: fullName(v.actor),
      level: levelUi[v.level],
      action: actionUi[v.action],
      comment: v.comment ?? undefined,
      fromStatus: v.fromStatus ? eventStatusUi[v.fromStatus] : undefined,
      toStatus: eventStatusUi[v.toStatus],
      relevance: v.relevance ?? undefined,
      resourcesNote: v.resourcesNote ?? undefined,
      budgetAllocated: num(v.budgetAllocated),
      budgetCode: v.budgetCode ?? undefined,
    })),
    permissions: opts.permissions ?? {},
  }
}

// ─────────── Soumissions ───────────

export const submissionInclude = {
  theme: true,
  authors: { orderBy: { position: 'asc' } },
  files: { orderBy: { version: 'desc' }, include: { originalFile: true } },
  assignments: {
    orderBy: { anonLabel: 'asc' },
    include: {
      evaluation: { include: { scores: { include: { criterion: true } } } },
      evaluator: { select: { id: true, firstName: true, lastName: true, title: true, institution: { select: { name: true } } } },
    },
  },
  decisions: { orderBy: { createdAt: 'desc' }, include: { decidedBy: { select: { firstName: true, lastName: true, title: true } } } },
  event: { select: { id: true, slug: true, title: true, reviewDeadline: true } },
} satisfies Prisma.SubmissionInclude

export type SubmissionWithAll = Prisma.SubmissionGetPayload<{ include: typeof submissionInclude }>

type Assignment = SubmissionWithAll['assignments'][number]

function reviewScores(a: Assignment) {
  return Object.fromEntries((a.evaluation?.scores ?? []).map((s) => [s.criterion.key, s.score]))
}

const baseSubmission = (s: SubmissionWithAll) => ({
  id: s.id,
  code: s.number,
  eventId: s.eventId,
  eventTitle: s.event.title,
  title: s.title,
  abstract: s.abstract,
  keywords: s.keywords,
  track: s.theme.name,
  themeId: s.themeId,
  submittedAt: day(s.createdAt)!,
  status: submissionStatusUi[s.status],
  version: s.version,
  doi: s.doi ?? undefined,
})

/** Vue AUTEUR : aucune identité d'évaluateur, aucun commentaire confidentiel. Rapports visibles après décision. */
export function serializeForAuthor(s: SubmissionWithAll) {
  const decided = s.decisions.length > 0
  const latest = s.decisions[0]
  return {
    ...baseSubmission(s),
    authors: s.authors.map((a) => ({ name: a.fullName, affiliation: a.affiliation, email: a.email, isCorresponding: a.isCorresponding })),
    fileName: s.files[0]?.originalFile.originalName ?? '',
    assignedReviewers: s.assignments.map((a) => a.anonLabel),
    reviews: decided
      ? s.assignments
          .filter((a) => a.evaluation)
          .map((a) => ({
            id: a.evaluation!.id,
            reviewerCode: a.anonLabel,
            scores: reviewScores(a),
            overallScore: num(a.evaluation!.overallScore),
            generalAssessment: a.evaluation!.generalAssessment,
            commentsAuthors: a.evaluation!.commentsToAuthors,
            commentsCommittee: '', // jamais transmis à l'auteur
            recommendation: recommendationUi[a.evaluation!.recommendation],
            submittedAt: day(a.evaluation!.submittedAt)!,
          }))
      : [],
    reviewsCompleted: s.assignments.filter((a) => a.evaluation).length,
    finalDecision: latest ? recommendationUi[latest.decision] : undefined,
    decisionComment: latest?.comment ?? undefined,
    decidedAt: latest ? day(latest.createdAt) : undefined,
    files: s.files.map((f) => ({ version: f.version, name: f.originalFile.originalName, uploadedAt: day(f.createdAt), isFinal: f.isFinal })),
    history: [...s.decisions].reverse().map((d) => ({ date: day(d.createdAt), decision: recommendationUi[d.decision], version: d.version })),
  }
}

/**
 * Vue ÉVALUATEUR (double aveugle) : construite par liste blanche.
 * Ne contient NI auteurs, NI affiliations, NI nom de fichier d'origine, NI identité des autres évaluateurs.
 */
export function serializeForEvaluator(s: SubmissionWithAll, evaluatorId: string) {
  const mine = s.assignments.find((a) => a.evaluatorId === evaluatorId)!
  return {
    ...baseSubmission(s),
    authors: [] as never[],
    fileName: `${s.number}-anonyme-v${s.version}.pdf`,
    assignedReviewers: [mine.anonLabel],
    assignment: { id: mine.id, label: mine.anonLabel, status: mine.status, dueAt: day(mine.dueAt ?? s.event.reviewDeadline) },
    reviews: mine.evaluation
      ? [
          {
            id: mine.evaluation.id,
            reviewerCode: mine.anonLabel,
            scores: reviewScores(mine),
            overallScore: num(mine.evaluation.overallScore),
            generalAssessment: mine.evaluation.generalAssessment,
            commentsAuthors: mine.evaluation.commentsToAuthors,
            commentsCommittee: mine.evaluation.confidentialComments,
            recommendation: recommendationUi[mine.evaluation.recommendation],
            submittedAt: day(mine.evaluation.submittedAt)!,
          },
        ]
      : [],
  }
}

/** Vue COMITÉ (président / organisateur) : tout, y compris commentaires confidentiels. */
export function serializeForCommittee(s: SubmissionWithAll) {
  const latest = s.decisions[0]
  return {
    ...baseSubmission(s),
    authors: s.authors.map((a) => ({ name: a.fullName, affiliation: a.affiliation, email: a.email, isCorresponding: a.isCorresponding })),
    fileName: s.files[0]?.originalFile.originalName ?? '',
    assignedReviewers: s.assignments.map((a) => a.anonLabel),
    assignmentsDetail: s.assignments.map((a) => ({
      id: a.id,
      label: a.anonLabel,
      evaluatorId: a.evaluatorId,
      evaluatorName: fullName(a.evaluator),
      evaluatorInstitution: a.evaluator.institution?.name ?? '',
      method: a.method,
      status: a.status,
    })),
    reviews: s.assignments
      .filter((a) => a.evaluation)
      .map((a) => ({
        id: a.evaluation!.id,
        reviewerCode: a.anonLabel,
        scores: reviewScores(a),
        overallScore: num(a.evaluation!.overallScore),
        generalAssessment: a.evaluation!.generalAssessment,
        commentsAuthors: a.evaluation!.commentsToAuthors,
        commentsCommittee: a.evaluation!.confidentialComments,
        recommendation: recommendationUi[a.evaluation!.recommendation],
        submittedAt: day(a.evaluation!.submittedAt)!,
      })),
    averageScore: avg(s.assignments.map((a) => num(a.evaluation?.overallScore)).filter((x): x is number => x != null)),
    finalDecision: latest ? recommendationUi[latest.decision] : undefined,
    decisionComment: latest?.comment ?? undefined,
    decisions: s.decisions.map((d) => ({
      date: d.createdAt.toISOString(),
      decision: recommendationUi[d.decision],
      comment: d.comment ?? undefined,
      version: d.version,
      by: fullName(d.decidedBy),
    })),
    files: s.files.map((f) => ({ version: f.version, name: f.originalFile.originalName, uploadedAt: day(f.createdAt), isFinal: f.isFinal })),
  }
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : undefined)

// ─────────── Inscriptions ───────────

export const registrationInclude = {
  payment: { include: { transaction: true } },
  transactions: { orderBy: { createdAt: 'desc' } },
  attendances: { orderBy: { checkedInAt: 'asc' } },
  documents: true,
  user: { select: { matricule: true } },
  event: { select: { id: true, title: true, slug: true, startDate: true, endDate: true, endTime: true, timezone: true } },
} satisfies Prisma.RegistrationInclude

export type RegistrationWithAll = Prisma.RegistrationGetPayload<{ include: typeof registrationInclude }>

export function serializeRegistration(r: RegistrationWithAll, opts: { includeQr: boolean }) {
  const paid = !!r.payment
  const firstAttendance = r.attendances[0]
  const doc = (k: 'RECEIPT' | 'BADGE' | 'CERTIFICATE') => r.documents.find((d) => d.kind === k && !d.revokedAt)?.verificationCode
  return {
    id: r.id,
    reference: r.reference,
    eventId: r.eventId,
    eventTitle: r.event.title,
    participantName: `${r.firstName} ${r.lastName}`,
    matricule: r.user?.matricule ?? undefined,
    firstName: r.firstName,
    lastName: r.lastName,
    email: r.email,
    phone: r.phone ?? undefined,
    institution: r.institution,
    category: categoryUi[r.category],
    status: registrationStatusUi(r.status, paid),
    amount: Number(r.amount),
    basePrice: Number(r.basePrice),
    negotiatedPrice: Number(r.negotiatedPrice),
    priceDelta: Number(r.priceDelta),
    createdAt: day(r.createdAt)!,
    badgeNumber: r.badgeNumber,
    payment: r.payment
      ? {
          reference: r.payment.transaction.reference,
          method: providerLabel[r.payment.provider],
          paidAt: day(r.payment.paidAt)!,
          paidAtIso: r.payment.paidAt.toISOString(),
          amount: Number(r.payment.amount),
        }
      : undefined,
    transactions: r.transactions.map((t) => ({
      reference: t.reference,
      provider: t.provider,
      method: providerLabel[t.provider],
      amount: Number(t.amount),
      status: t.status.toLowerCase(),
      failureReason: t.failureReason ?? undefined,
      createdAt: t.createdAt.toISOString(),
      completedAt: t.completedAt?.toISOString(),
    })),
    qrCode: opts.includeQr ? r.qrToken : '',
    attended: r.attendances.length > 0,
    attendedAt: firstAttendance ? firstAttendance.checkedInAt.toISOString() : undefined,
    attendanceDays: r.attendances.map((a) => day(a.day)),
    attendanceMethod: firstAttendance?.method,
    documents: { receipt: doc('RECEIPT'), badge: doc('BADGE'), certificate: doc('CERTIFICATE') },
    certificate: {
      availableAt: eventEndsAt(r.event).toISOString(),
      eventEnded: eventHasEnded(r.event),
      /** Téléchargeable : manifestation terminée ET présence enregistrée. */
      available: eventHasEnded(r.event) && r.status === 'CONFIRMED' && r.attendances.length > 0,
    },
  }
}
