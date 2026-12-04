export type Role =
  | 'organisateur'
  | 'directeur_labo'
  | 'doyen'
  | 'rectorat'
  | 'president_comite'
  | 'evaluateur'
  | 'auteur'
  | 'participant'
  | 'agent_ats'

export type EventType =
  | 'Conférence internationale'
  | 'Conférence nationale'
  | 'Séminaire'
  | 'Workshop'
  | 'Journée d’étude'
  | 'Symposium'
  | 'Compétition scientifique'

export type EventStatus =
  | 'brouillon'
  | 'attente_n2'
  | 'validee_n2'
  | 'attente_n3'
  | 'validee'
  | 'refusee'
  | 'a_corriger'

export interface Decision {
  id: string
  date: string
  actor: string
  level: 'Organisateur' | 'Directeur de laboratoire' | 'Doyen (N2)' | 'Rectorat (N3)'
  action: 'Soumission' | 'Validation' | 'Refus' | 'Demande de correction' | 'Modification'
  comment?: string
}

export interface ProgramItem {
  day: string
  time: string
  title: string
  speaker?: string
}

export interface Speaker {
  name: string
  affiliation: string
  topic: string
}

export interface ScientificEvent {
  id: string
  slug: string
  title: string
  type: EventType
  description: string
  objectives: string[]
  themes: string[]
  laboratory: string
  faculty: string
  responsible: string
  startDate: string
  endDate: string
  location: string
  submissionDeadline: string
  notificationDate?: string
  registrationDeadline?: string
  budget: number
  documents: string[]
  status: EventStatus
  cover: string
  scientificCommittee: string[]
  organizingCommittee: string[]
  program: ProgramItem[]
  speakers: Speaker[]
  contactEmail: string
  fees: Record<ParticipantCategory, number>
  history: Decision[]
  participantsCount: number
  papersCount: number
}

export type PaperStatus =
  | 'soumis'
  | 'en_evaluation'
  | 'accepte'
  | 'accepte_reserve'
  | 'refuse'

export type Recommendation = 'accepte' | 'accepte_reserve' | 'refuse'

export interface PaperAuthor {
  name: string
  affiliation: string
  email: string
}

export interface Review {
  id: string
  reviewerCode: string
  scores: { pertinence: number; originalite: number; methodologie: number; presentation: number }
  commentsAuthors: string
  commentsCommittee: string
  recommendation: Recommendation
  submittedAt: string
}

export interface Paper {
  id: string
  code: string
  eventId: string
  title: string
  abstract: string
  keywords: string[]
  authors: PaperAuthor[]
  fileName: string
  submittedAt: string
  status: PaperStatus
  track: string
  assignedReviewers: string[]
  reviews: Review[]
  finalDecision?: Recommendation
}

export type ParticipantCategory = 'communicant' | 'auditeur' | 'etudiant' | 'personnel'

export type RegistrationStatus = 'en_attente' | 'confirmee' | 'paiement_attente' | 'payee' | 'annulee'

export interface Registration {
  id: string
  eventId: string
  participantName: string
  email: string
  institution: string
  category: ParticipantCategory
  status: RegistrationStatus
  amount: number
  createdAt: string
  payment?: Payment
  qrCode: string
  attended?: boolean
  attendedAt?: string
}

export interface Payment {
  reference: string
  method: 'Carte CIB / Edahabia (simulation)' | 'Virement bancaire (simulation)'
  paidAt: string
  amount: number
}

export interface Notification {
  id: string
  title: string
  body: string
  date: string
  read: boolean
  href?: string
}

export interface DemoUser {
  name: string
  email: string
  role: Role
  title: string
  affiliation: string
  initials: string
}

export interface Laboratory {
  name: string
  acronym: string
  faculty: string
  domain: string
  members: number
}

export interface Announcement {
  id: string
  date: string
  title: string
  excerpt: string
  tag: 'Appel à communications' | 'Résultats' | 'Inscriptions' | 'Information'
}
