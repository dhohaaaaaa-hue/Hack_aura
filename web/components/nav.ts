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
  { href: '/espace/tableau-de-bord', label: 'Tableau de bord', show: (me) => me.permissions.dashboard },
  { href: '/espace/evenements', label: 'Événements', show: (me) => me.permissions.events !== 'none' || me.eventRoles.some((r) => r.role !== 'AUTHOR') },
  { href: '/espace/validations', label: 'Dossiers à valider', show: (me) => me.permissions.validateN2 || me.permissions.validateN3 },
  { href: '/espace/soumissions', label: 'Mes soumissions', show: (me) => !['N1_DEPARTMENT', 'N2_FACULTY', 'N3_RECTORATE', 'A3_ATS'].includes(me.profile) },
  { href: '/espace/inscriptions', label: 'Mes inscriptions', show: () => true },
  { href: '/espace/evaluations', label: 'Mes évaluations', show: (me) => hasEventRole(me, 'EVALUATOR') },
  { href: '/espace/comite', label: 'Comité scientifique', show: (me) => hasEventRole(me, 'PRESIDENT') || me.permissions.canPropose },
  { href: '/espace/accueil', label: 'Accueil des participants', show: (me) => me.permissions.scanBadges || me.permissions.canPropose },
  { href: '/espace/journal', label: 'Journal des actions', show: (me) => ['N2_FACULTY', 'N3_RECTORATE', 'ADMIN'].includes(me.profile) },
  { href: '/espace/notifications', label: 'Notifications', show: () => true },
]

export const visibleNav = (me: Me) => NAV.filter((i) => i.show(me))
export { hasEventRole }
