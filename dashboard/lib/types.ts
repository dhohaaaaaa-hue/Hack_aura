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
  pending: Array<{ id: string; title: string; since: string; level: 'N2' | 'N3' }>
  events: EventRow[]
}

/** Espaces qui ouvrent le tableau de bord (le serveur reste seul juge). */
export const DASHBOARD_ROLES = ['rectorat', 'admin', 'doyen', 'chef_departement', 'directeur_labo', 'organisateur', 'president_comite', 'agent_ats'] as const

export const ROLE_LABELS: Record<string, string> = {
  rectorat: 'Rectorat – N3',
  admin: 'Administrateur',
  doyen: 'Doyen – N2',
  chef_departement: 'Chef de département – N1',
  directeur_labo: 'Directeur de laboratoire',
  organisateur: 'Organisateur',
  president_comite: 'Président du comité scientifique',
  agent_ats: 'Agent ATS',
}

export const STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  attente_n2: 'En attente N2',
  attente_n3: 'En attente N3',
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

export interface CommitteeSubmission {
  id: string
  number: string
  title: string
  theme: string
  status: string
  assigned: number
  done: number
  averageScore: number | null
  recommendations: Array<{ label: string; score: number; recommendation: 'ACCEPT' | 'MINOR_REVISION' | 'REJECT' }>
  late: Array<{ label: string; dueAt: string; remindedAt: string | null }>
}

export interface CommitteeEvent {
  id: string
  title: string
  slug: string
  reviewDeadline: string | null
  progress: { submissions: number; assigned: number; done: number; rate: number | null; late: number; decided: number }
  submissions: CommitteeSubmission[]
}

/** Espaces qui pilotent un comité scientifique (CO-06) */
export const COMMITTEE_ROLES = ['president_comite', 'organisateur', 'directeur_labo', 'admin']
