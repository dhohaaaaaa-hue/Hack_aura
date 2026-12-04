export type ScopeLevel = 'university' | 'faculty' | 'department' | 'laboratory' | 'organizer' | 'attendance'

export interface Me {
  id: string
  name: string
  role: string
  roles: string[]
  title: string
  initials: string
  affiliation: string
}

export interface Count {
  label: string
  count: number
}

export interface EventRow {
  id: string
  slug: string
  title: string
  type: string
  status: string
  phase: 'dossier' | 'a_venir' | 'en_cours' | 'terminee'
  startDate: string
  endDate: string
  faculty: string
  laboratory: string
  finalReport: boolean
  registrations: number
  confirmed: number
  present: number
  submissions?: number
  accepted?: number
  budgetRequested?: number
  budgetAllocated?: number | null
  revenue?: number
}

export interface Targets {
  year: number
  events: number
  participants: number
  submissions: number
  budgetEnvelope: number | null
  updatedAt?: string
  canManage?: boolean
}

export interface Overview {
  scope: { level: ScopeLevel; label: string; role: string; canManage: boolean; financial: boolean; scientific: boolean }
  year: number | null
  generatedAt: string
  kpis: {
    events: { total: number; byStatus: Record<string, number>; published: number; upcoming: number; finished: number }
    registrations: { total: number; confirmed: number; pendingPayment: number; present: number; attendanceRate: number | null; certificates: number }
    submissions?: { total: number; accepted: number; rejected: number; pending: number; acceptanceRate: number | null; reviewsAssigned: number; reviewsDone: number }
    finance?: { budgetRequested: number; budgetAllocated: number; revenue: number; paid: number; pendingAmount: number }
    validation: { avgN2Days: number | null; avgN3Days: number | null }
  }
  charts: {
    eventsByMonth: Array<{ month: string; count: number }>
    eventsByType: Count[]
    byUnit: Array<{ name: string; events: number; participants: number }>
    registrationsByCategory: Count[]
    submissionsByStatus?: Count[]
  }
  targets: Targets | null
  pending: Array<{ id: string; title: string; since: string; level: string }>
  events: EventRow[]
}

/** Espaces qui ouvrent le tableau de bord (le serveur reste seul juge). */
/** CDC § 3 : profils de pilotage : chef de département, doyen (faculté), Rectorat, plus l'administrateur. */
export const DASHBOARD_ROLES = ['rectorat', 'admin', 'doyen', 'chef_departement'] as const

export const ROLE_LABELS: Record<string, string> = {
  rectorat: 'Rectorat',
  admin: 'Administrateur',
  doyen: 'Doyen',
  chef_departement: 'Chef de département',
  directeur_labo: 'Directeur de laboratoire',
  organisateur: 'Organisateur',
  president_comite: 'Président du comité scientifique',
  agent_ats: 'Agent ATS',
}

export const STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  attente_avis: 'En attente de l’avis du laboratoire',
  attente_n2: 'En attente de la décision du doyen',
  attente_n3: 'En attente de la validation du Rectorat',
  validee: 'Validée',
  refusee: 'Refusée',
  a_corriger: 'À corriger',
}

export const PHASE_LABELS: Record<EventRow['phase'], string> = {
  dossier: 'Dossier',
  a_venir: 'À venir',
  en_cours: 'En cours',
  terminee: 'Terminée',
}

export interface RegistrationRow {
  id: string
  reference: string
  name: string
  student: boolean
  matricule: string | null
  institution: string
  event: string
  eventId: string
  organizer: string
  category: string
  basePrice: number
  negotiatedPrice: number
  priceDelta: number
  status: string
  paid: boolean
  failedPayments: number
  present: boolean
  certificate: boolean
  createdAt: string
}

export interface RegistrationsResponse {
  total: number
  page: number
  pageSize: number
  negotiation: {
    registrations: number
    students: number
    negotiated: number
    rate: number | null
    discounts: number
    increases: number
    totalDelta: number
    averageDelta: number | null
    byCategory: Array<{ label: string; count: number; negotiated: number; totalDelta: number; base: number; negotiatedTotal: number }>
  }
  rows: RegistrationRow[]
}

export interface OrganizerEvent {
  id: string
  title: string
  type: string
  status: string
  startDate: string
  registrations: number
  students: number
  confirmed: number
  present: number
  negotiated: number
  revenue: number
}

export interface Organizer {
  id: string
  name: string
  position: string
  laboratory: string
  events: OrganizerEvent[]
  totals: { events: number; approved: number; registrations: number; students: number; present: number; negotiated: number; revenue: number }
}

export interface HistoryItem {
  at: string
  type: 'validation' | 'decision' | 'registration' | 'payment' | 'attendance' | 'certificate'
  event: string
  eventId: string
  title: string
  detail: string
  actor: string
}
