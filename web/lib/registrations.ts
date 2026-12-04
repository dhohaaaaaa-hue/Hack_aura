export type Category = 'PRESENTER' | 'ATTENDEE' | 'STUDENT'
export type Provider = 'CIB' | 'EDAHABIA' | 'SATIM'

export interface TransactionDto {
  reference: string
  provider: Provider
  providerLabel: string
  amount: number
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED'
  failureReason: string | null
  cardLast4: string | null
  createdAt: string
  completedAt: string | null
}

export interface RegistrationDto {
  id: string
  reference: string
  event: { id: string; slug: string; title: string; startDate: string; endDate: string; location: string }
  firstName: string
  lastName: string
  email: string
  institution: string
  category: Category
  categoryLabel: string
  amount: number
  status: 'PENDING_PAYMENT' | 'PAID'
  statusLabel: string
  paidAt: string | null
  createdAt: string
  checkedInAt: string | null
  receipt: { verificationCode: string; issuedAt: string } | null
  badgeAvailable: boolean
  certificateAvailable: boolean
  eventOver: boolean
  transactions: TransactionDto[]
  relation: 'owner' | 'staff'
}

export const PROVIDERS: Array<{ id: Provider; label: string; hint: string }> = [
  { id: 'CIB', label: 'Carte CIB', hint: 'Cartes interbancaires des banques algériennes' },
  { id: 'EDAHABIA', label: 'Edahabia', hint: 'Carte d’Algérie Poste' },
  { id: 'SATIM', label: 'SATIM', hint: 'Plateforme de paiement en ligne interbancaire' },
]

export const TX_STATUS = {
  PENDING: { label: 'En cours', tone: 'amber' },
  SUCCEEDED: { label: 'Réussi', tone: 'green' },
  FAILED: { label: 'Échoué', tone: 'red' },
} as const

/**
 * Clé personnelle d'un participant sans compte : reçue dans le lien (?cle=…), gardée le temps de
 * l'onglet (sessionStorage) puis retirée de l'adresse pour ne pas rester dans l'historique.
 */
export function registrationKey(id: string, fromUrl?: string | null) {
  try {
    if (fromUrl) sessionStorage.setItem(`r6-reg-${id}`, fromUrl)
    return sessionStorage.getItem(`r6-reg-${id}`) ?? ''
  } catch {
    return fromUrl ?? ''
  }
}

export const keyHeaders = (key: string): Record<string, string> => (key ? { 'X-Registration-Key': key } : {})
