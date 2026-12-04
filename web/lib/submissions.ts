export type SubStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'MINOR_REVISION'

export interface Review {
  label: string
  status: 'ASSIGNED' | 'DONE'
  total: number | null
  recommendation: SubStatus | null
  scores: Array<{ criterion: string; weight: number; value: number | null }>
  commentToAuthors: string | null
  commentToCommittee?: string | null
  submittedAt: string | null
  assignmentId?: string
  evaluator?: string
  evaluatorInstitution?: string
  dueAt?: string | null
  late?: boolean
  remindedAt?: string | null
}

export interface SubmissionDto {
  id: string
  number: string
  title: string
  abstract: string
  keywords: string[]
  theme: string
  version: number
  event: { id: string; slug: string; title: string }
  criteria: Array<{ id: string; label: string; weight: number }>
  relation: 'author' | 'committee' | 'evaluator'
  status?: SubStatus
  statusLabel?: string
  createdAt?: string
  decidedAt?: string | null
  decisionNote?: string | null
  authors?: Array<{ fullName: string; email: string; affiliation: string }>
  fileName?: string | null
  final?: { name: string | null; at: string } | null
  reviewProgress?: { assigned: number; done: number }
  reviews?: Review[]
  submitter?: string
  average?: number | null
  assignment?: { id: string; label: string; status: 'ASSIGNED' | 'DONE'; dueAt: string | null; late: boolean; evaluation: Review | null }
}

export const SUB_STATUS: Record<SubStatus, { label: string; tone: 'gray' | 'blue' | 'green' | 'red' | 'amber' }> = {
  SUBMITTED: { label: 'Soumise', tone: 'gray' },
  UNDER_REVIEW: { label: 'En évaluation', tone: 'blue' },
  ACCEPTED: { label: 'Acceptée', tone: 'green' },
  REJECTED: { label: 'Refusée', tone: 'red' },
  MINOR_REVISION: { label: 'Révision mineure', tone: 'amber' },
}

export const DECISIONS = [
  ['ACCEPTED', 'Accepter'],
  ['MINOR_REVISION', 'Révision mineure'],
  ['REJECTED', 'Refuser'],
] as const
