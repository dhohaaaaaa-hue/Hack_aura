import type { EventStatus, PaperStatus, ParticipantCategory, Recommendation, RegistrationStatus } from './types'

export type Tone = 'neutral' | 'pending' | 'progress' | 'success' | 'danger' | 'warning'

export const eventStatusMeta: Record<EventStatus, { label: string; tone: Tone }> = {
  brouillon: { label: 'Brouillon', tone: 'neutral' },
  attente_avis: { label: 'En attente de l’avis du directeur de laboratoire', tone: 'pending' },
  attente_n2: { label: 'En attente de la décision du doyen', tone: 'pending' },
  validee_n2: { label: 'Acceptée par le doyen', tone: 'progress' },
  attente_n3: { label: 'En attente du rectorat', tone: 'pending' },
  validee: { label: 'Validée et publiée', tone: 'success' },
  refusee: { label: 'Refusée', tone: 'danger' },
  a_corriger: { label: 'À corriger', tone: 'warning' },
}

export const paperStatusMeta: Record<PaperStatus, { label: string; tone: Tone }> = {
  soumis: { label: 'Soumis', tone: 'neutral' },
  en_evaluation: { label: 'En cours d’évaluation', tone: 'pending' },
  accepte: { label: 'Accepté', tone: 'success' },
  accepte_reserve: { label: 'Accepté sous réserve', tone: 'progress' },
  revise: { label: 'Version révisée', tone: 'pending' },
  refuse: { label: 'Refusé', tone: 'danger' },
  retire: { label: 'Retiré', tone: 'neutral' },
}

export const recommendationLabels: Record<Recommendation, string> = {
  accepte: 'Accepté',
  accepte_reserve: 'Accepté sous réserve de modifications',
  refuse: 'Refusé',
}

export const registrationStatusMeta: Record<RegistrationStatus, { label: string; tone: Tone }> = {
  en_attente: { label: 'En attente', tone: 'neutral' },
  confirmee: { label: 'Confirmée', tone: 'progress' },
  paiement_attente: { label: 'Paiement en attente', tone: 'pending' },
  payee: { label: 'Payée', tone: 'success' },
  annulee: { label: 'Annulée', tone: 'danger' },
}

export const categoryLabels: Record<ParticipantCategory, string> = {
  communicant: 'Communicant',
  auditeur: 'Auditeur',
  etudiant: 'Étudiant',
  personnel: 'Personnel universitaire',
}

export const categoryDescriptions: Record<ParticipantCategory, string> = {
  communicant: 'Auteur d’une communication acceptée',
  auditeur: 'Chercheur ou professionnel assistant aux travaux',
  etudiant: 'Étudiant en master ou doctorat (justificatif requis)',
  personnel: 'Enseignant ou personnel de l’UBMA',
}

export function formatDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat('fr-DZ', opts).format(d)
}

export function formatDateRange(start: string, end: string) {
  if (!end || start === end) return formatDate(start)
  const s = new Date(start)
  const e = new Date(end)
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
    return `${s.getDate()}–${formatDate(end)}`
  }
  return `${formatDate(start, { day: 'numeric', month: 'short' })} – ${formatDate(end)}`
}

export function formatDZD(amount: number) {
  return `${new Intl.NumberFormat('fr-DZ').format(amount)} DA`
}
