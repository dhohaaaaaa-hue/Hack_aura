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
  | 'chef_departement'
  | 'admin'
  | 'service_manifestations'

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
  | 'attente_avis'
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
  level: 'Organisateur' | 'Directeur de laboratoire' | 'Chef de département' | 'Doyen' | 'Rectorat'
  action: 'Soumission' | 'Validation' | 'Refus' | 'Demande de correction' | 'Modification' | 'Création' | 'Avis'
  comment?: string
  timestamp?: string
  fromStatus?: EventStatus
  toStatus?: EventStatus
  budgetAllocated?: number
  budgetCode?: string
}

export interface EvaluationCriterion {
  key: string
  label: string
  weight: number
  maxScore: number
}

export interface EventCfp {
  published: boolean
  isOpen: boolean
  openAt?: string
  deadline?: string
  acceptedFormats: string[]
  maxFileSizeMb: number
  instructions: string
  reviewersPerSubmission: number
}

export interface BudgetLine {
  category: string
  label: string
  amount: number
}

export interface EventPermissions {
  canEdit?: boolean
  canSubmit?: boolean
  canValidateN2?: boolean
  canValidateN3?: boolean
  canManageCommittee?: boolean
  canManageSubmissions?: boolean
  canManageRegistrations?: boolean
  canDecideSubmissions?: boolean
  canDownloadProposal?: boolean
  /** Directeur du laboratoire porteur : dépôt de l'avis officiel (PDF) */
  canSubmitAvis?: boolean
  [key: string]: boolean | undefined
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
  /** Budget détaillé par poste (le total constitue le budget demandé) */
  budgetLines?: BudgetLine[]
  /** Date de soumission (ISO) */
  submittedAt?: string
  /** Motif du dernier refus ou de la dernière demande de correction */
  rejectionReason?: string
  documents: string[]
  status: EventStatus
  cover: string
  scientificCommittee: string[]
  organizingCommittee: string[]
  program: ProgramItem[]
  speakers: Speaker[]
  contactEmail: string
  fees: Record<ParticipantCategory, number>
  /** Bornes du tarif négociable par catégorie (fournies par l'API) */
  feeBounds?: Partial<Record<ParticipantCategory, FeeBounds>>
  laboratoryOther?: string
  /** Heure de fin de la dernière journée (HH:MM, fuseau de la manifestation) */
  endTime?: string
  timezone?: string
  history: Decision[]
  participantsCount: number
  papersCount: number
  // Champs fournis par l'API
  titleEn?: string
  descriptionEn?: string
  themesEn?: string[]
  themeOptions?: Array<{ id: string; name: string; nameEn?: string }>
  laboratoryId?: string
  facultyId?: string
  isInternational?: boolean
  reviewDeadline?: string
  budgetAllocated?: number
  budgetCode?: string
  attachments?: Array<{ id: string; name: string }>
  committeeMembers?: Array<{ name: string; institution: string; role: 'president' | 'membre'; isExternal: boolean }>
  cfp?: EventCfp
  criteria?: EvaluationCriterion[]
  permissions?: EventPermissions
  organizerId?: string
  organizerName?: string
  facultyName?: string
  departmentName?: string
  /** Avis officiel du directeur de laboratoire (document distinct de la proposition et des pièces jointes) */
  labOpinions?: LabOpinion[]
}

export interface LabOpinion {
  id: string
  opinion: 'favorable' | 'reserve' | 'defavorable'
  label: string
  comment?: string
  author: string
  timestamp: string
  fileName: string
  fileSize?: number
}

export type PaperStatus =
  | 'soumis'
  | 'en_evaluation'
  | 'accepte'
  | 'accepte_reserve'
  | 'revise'
  | 'refuse'
  | 'retire'

export type Recommendation = 'accepte' | 'accepte_reserve' | 'refuse'

export interface PaperAuthor {
  name: string
  affiliation: string
  email: string
}

export interface Review {
  id: string
  reviewerCode: string
  scores: Record<string, number>
  commentsAuthors: string
  commentsCommittee: string
  recommendation: Recommendation
  submittedAt: string
  overallScore?: number
  generalAssessment?: string
}

export interface AssignmentDetail {
  id: string
  label: string
  evaluatorId: string
  evaluatorName: string
  evaluatorInstitution: string
  method: string
  status: string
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
  // Champs fournis par l'API (selon la vue : auteur, évaluateur ou comité)
  eventTitle?: string
  themeId?: string
  version?: number
  doi?: string
  reviewsCompleted?: number
  decisionComment?: string
  decidedAt?: string
  averageScore?: number
  assignment?: { id: string; label: string; status: string; dueAt?: string }
  assignmentsDetail?: AssignmentDetail[]
  decisions?: Array<{ date: string; decision: Recommendation; comment?: string; version: number; by: string }>
  files?: Array<{ version: number; name: string; uploadedAt?: string; isFinal: boolean }>
}

export type ParticipantCategory = 'communicant' | 'auditeur' | 'etudiant' | 'personnel'

export type RegistrationStatus = 'en_attente' | 'confirmee' | 'paiement_attente' | 'payee' | 'annulee'

export interface FeeBounds {
  base: number
  min: number
  max: number
  step: number
  negotiable: boolean
}

export interface Registration {
  id: string
  eventId: string
  participantName: string
  /** Matricule du compte (inscription avec compte) */
  matricule?: string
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
  // Champs fournis par l'API
  reference?: string
  eventTitle?: string
  firstName?: string
  lastName?: string
  phone?: string
  badgeNumber?: string
  transactions?: PaymentTransaction[]
  attendanceDays?: string[]
  documents?: { receipt?: string; badge?: string; certificate?: string }
  /** Tarif de base de la catégorie, tarif négocié retenu et écart (négocié − base) */
  basePrice?: number
  negotiatedPrice?: number
  priceDelta?: number
  /** Attestation : téléchargeable seulement après la fin de la manifestation, pour les présents */
  certificate?: { available: boolean; eventEnded: boolean; availableAt: string }
  /** jeton d'accès d'une inscription sans compte (conservé localement pour le suivi) */
  accessToken?: string
}

export interface Payment {
  reference: string
  method: string
  paidAt: string
  paidAtIso?: string
  amount: number
}

export interface PaymentTransaction {
  reference: string
  provider: 'CIB' | 'EDAHABIA' | 'SATIM'
  method: string
  amount: number
  status: 'pending' | 'succeeded' | 'failed' | 'timeout' | 'expired' | 'cancelled'
  failureReason?: string
  createdAt: string
  completedAt?: string
}

export interface Notification {
  id: string
  type?: string
  title: string
  body: string
  date: string
  read: boolean
  href?: string
  createdAt?: string
  /** Manifestation concernée */
  event?: { id: string; title: string; slug: string }
}

export interface DemoUser {
  id?: string
  roles?: Role[]
  firstName?: string
  lastName?: string
  institution?: string
  name: string
  email: string | null
  matricule?: string | null
  /** Profil enregistré en base (étudiant, enseignant, doyen…) */
  accountRole?: string
  accountRoleLabel?: string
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
