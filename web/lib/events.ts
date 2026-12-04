export type EventStatus = 'DRAFT' | 'PENDING_N2' | 'PENDING_N3' | 'APPROVED' | 'REJECTED'
export type Category = 'PRESENTER' | 'ATTENDEE' | 'STUDENT'

export interface EventDto {
  id: string
  slug: string
  type: string
  typeLabel: string
  title: string
  titleEn: string | null
  description: string
  descriptionEn: string | null
  objectives: string
  resources: string
  location: string
  startDate: string
  endDate: string
  budgetEstimated: number
  budgetAllocated: number | null
  budgetCode: string | null
  status: EventStatus
  rejectionReason: string | null
  organizer: { id: string; name: string; email: string }
  laboratory: string | null
  laboratoryCode: string | null
  department: string | null
  faculty: string
  themes: Array<{ id: string; name: string }>
  fees: Record<Category, number>
  cfp: {
    open: boolean
    format: string
    submissionDeadline: string | null
    reviewDeadline: string | null
    notificationDate: string | null
    registrationDeadline: string | null
    reviewersPerSubmission: number
  }
  program: string
  criteria: Array<{ id: string; label: string; weight: number }>
  committee: Array<{ id: string; userId: string; name: string; email?: string; institution: string; role: 'PRESIDENT' | 'EVALUATOR'; isExternal: boolean; invitationPending?: boolean }>
  timeline: {
    createdAt: string
    submittedAt: string | null
    publishedAt: string | null
    validations: Array<{ level: 'N2' | 'N3'; decision: 'APPROVED' | 'REJECTED'; opinion: string; scientificValue: number | null; resourcesNote: string | null; budgetAllocated: number | null; budgetCode: string | null; actor: string; at: string }>
  }
  permissions?: { manage: boolean; edit: boolean; submit: boolean; validateN2: boolean; validateN3: boolean; registrations: boolean; issueCertificates: boolean }
}

export const EVENT_TYPES = [
  ['NATIONAL_CONFERENCE', 'Conférence nationale'],
  ['INTERNATIONAL_CONFERENCE', 'Conférence internationale'],
  ['STUDY_DAY', 'Journée d’étude'],
  ['WORKSHOP', 'Workshop'],
  ['SEMINAR', 'Séminaire'],
] as const

export const STATUS: Record<EventStatus, { label: string; tone: 'gray' | 'amber' | 'blue' | 'green' | 'red' }> = {
  DRAFT: { label: 'Brouillon', tone: 'gray' },
  PENDING_N2: { label: 'En attente du doyen (N2)', tone: 'amber' },
  PENDING_N3: { label: 'En attente du rectorat (N3)', tone: 'blue' },
  APPROVED: { label: 'Validé et publié', tone: 'green' },
  REJECTED: { label: 'Refusé — à corriger', tone: 'red' },
}

export const CATEGORY_LABELS: Record<Category, string> = { PRESENTER: 'Présentateur', ATTENDEE: 'Auditeur', STUDENT: 'Étudiant' }
