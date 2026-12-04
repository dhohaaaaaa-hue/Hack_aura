import type { Me } from '@/lib/session'
import { hasEventRole } from '@/lib/session'

export interface NavItem {
  href: string
  label: string
  show: (me: Me) => boolean
}

/** Menu de l'espace privé : chaque entrée n'apparaît que pour les profils qui y ont droit (le serveur revérifie). */
export const NAV: NavItem[] = [
  { href: '/espace', label: 'Accueil', show: () => true },
  { href: '/espace/evenements', label: 'Événements', show: (me) => me.permissions.events !== 'none' || me.eventRoles.some((r) => r.role !== 'AUTHOR') },
  { href: '/espace/validations', label: 'Dossiers à valider', show: (me) => me.permissions.validateN2 || me.permissions.validateN3 },
  { href: '/espace/journal', label: 'Journal des actions', show: (me) => ['N2_FACULTY', 'N3_RECTORATE', 'ADMIN'].includes(me.profile) },
  { href: '/espace/notifications', label: 'Notifications', show: () => true },
]

export const visibleNav = (me: Me) => NAV.filter((i) => i.show(me))
export { hasEventRole }
