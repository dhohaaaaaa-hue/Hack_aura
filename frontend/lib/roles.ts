import {
  Award,
  BarChart3,
  Bell,
  BadgeCheck,
  BedDouble,
  BookOpen,
  CalendarPlus,
  CalendarRange,
  ClipboardCheck,
  CreditCard,
  FilePlus2,
  FileText,
  Gavel,
  LayoutDashboard,
  Library,
  QrCode,
  ScanLine,
  ShieldCheck,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from './types'

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  future?: boolean
  /** Application distincte (navigation complète, hors routeur du site) */
  external?: boolean
}

export interface NavGroup {
  title: string
  items: NavItem[]
}

export const roleLabels: Record<Role, string> = {
  organisateur: 'Organisateur',
  directeur_labo: 'Directeur de laboratoire',
  doyen: 'Doyen',
  rectorat: 'Président du rectorat',
  president_comite: 'Président scientifique',
  evaluateur: 'Évaluateur',
  auteur: 'Auteur',
  participant: 'Étudiant / participant',
  agent_ats: 'Agent ATS',
  chef_departement: 'Chef de département',
  admin: 'Administrateur',
  service_manifestations: 'Service des manifestations',
}

export const roleDescriptions: Record<Role, string> = {
  organisateur: 'Proposer et piloter des manifestations',
  directeur_labo: 'Émettre l’avis du laboratoire sur les propositions',
  doyen: 'Accepter ou refuser les demandes de la faculté',
  rectorat: 'Validation finale des manifestations',
  president_comite: 'Affecter les évaluateurs et décider',
  evaluateur: 'Évaluer les communications en double aveugle',
  auteur: 'Soumettre et suivre ses communications',
  participant: 'S’inscrire, payer, obtenir badge et attestation',
  agent_ats: 'Accueil et contrôle de présence',
  chef_departement: 'Suivre les manifestations du département',
  admin: 'Superviser la plateforme et le journal d’audit',
  service_manifestations: 'Suivre les propositions soumises et le programme (consultation)',
}

const overview: NavItem = { label: 'Tableau de bord', href: '/espace', icon: LayoutDashboard }
/** Tableau de bord de pilotage : application séparée (/dashboard), même session et mêmes données — chef de département, doyen, Rectorat et administrateur (CDC § 3). */
const pilotage: NavItem = { label: 'Pilotage & indicateurs', href: '/dashboard', icon: BarChart3, external: true }
const general: NavGroup = { title: 'Général', items: [overview, pilotage] }
const notifications: NavItem = { label: 'Notifications', href: '/espace/notifications', icon: Bell }
const future: NavGroup = {
  title: 'Modules complémentaires',
  items: [
    { label: 'Hébergement', href: '/espace/hebergement', icon: BedDouble },
    { label: 'Actes & archives', href: '/espace/archives', icon: Library },
  ],
}

export const roleNavigation: Record<Role, NavGroup[]> = {
  organisateur: [
    { title: 'Général', items: [overview] },
    {
      title: 'Manifestations',
      items: [
        { label: 'Mes manifestations', href: '/espace/manifestations', icon: CalendarRange },
        { label: 'Nouvelle proposition', href: '/espace/manifestations/nouvelle', icon: CalendarPlus },
        { label: 'Inscriptions reçues', href: '/espace/participants', icon: Users },
      ],
    },
    future,
  ],
  directeur_labo: [
    { title: 'Général', items: [overview] },
    {
      title: 'Laboratoire',
      items: [
        { label: 'Manifestations du labo', href: '/espace/manifestations', icon: CalendarRange },
        { label: 'Nouvelle proposition', href: '/espace/manifestations/nouvelle', icon: CalendarPlus },
        { label: 'Avis à émettre', href: '/espace/validations', icon: ClipboardCheck },
      ],
    },
    future,
  ],
  doyen: [
    general,
    {
      title: 'Décision du doyen',
      items: [
        { label: 'Demandes à accepter', href: '/espace/validations', icon: Gavel },
        { label: 'Toutes les manifestations', href: '/espace/manifestations', icon: CalendarRange },
        // W4 : le rapport final est envoyé au doyen ; il le consulte ici.
        { label: 'Actes & rapports finaux', href: '/espace/archives', icon: Library },
      ],
    },
  ],
  rectorat: [
    general,
    {
      title: 'Validation finale',
      items: [
        { label: 'Demandes à valider', href: '/espace/validations', icon: ShieldCheck },
        { label: 'Programme universitaire', href: '/espace/manifestations', icon: CalendarRange },
      ],
    },
    future,
  ],
  president_comite: [
    { title: 'Général', items: [overview] },
    {
      title: 'Comité scientifique',
      items: [
        { label: 'Communications', href: '/espace/comite', icon: BookOpen },
        { label: 'Évaluations', href: '/espace/evaluations', icon: ClipboardCheck },
      ],
    },
    future,
  ],
  evaluateur: [
    { title: 'Général', items: [overview] },
    { title: 'Évaluation', items: [{ label: 'Articles assignés', href: '/espace/evaluations', icon: ClipboardCheck }] },
  ],
  auteur: [
    { title: 'Général', items: [overview] },
    {
      title: 'Communications',
      items: [
        { label: 'Mes soumissions', href: '/espace/soumissions', icon: FileText },
        { label: 'Nouvelle soumission', href: '/espace/soumissions/nouvelle', icon: FilePlus2 },
      ],
    },
    {
      title: 'Participation',
      items: [
        { label: 'Mes inscriptions', href: '/espace/inscriptions', icon: Ticket },
        { label: 'Mes attestations', href: '/espace/attestations', icon: Award },
      ],
    },
  ],
  participant: [
    { title: 'Général', items: [overview] },
    {
      title: 'Participation',
      items: [
        { label: 'Mes inscriptions', href: '/espace/inscriptions', icon: Ticket },
        { label: 'Paiements', href: '/espace/paiements', icon: CreditCard },
        { label: 'Mon badge', href: '/espace/badge', icon: QrCode },
        { label: 'Mes attestations', href: '/espace/attestations', icon: Award },
      ],
    },
    future,
  ],
  agent_ats: [
    { title: 'Général', items: [overview] },
    {
      title: 'Accueil',
      items: [
        { label: 'Contrôle de présence', href: '/espace/presence', icon: ScanLine },
        { label: 'Liste des inscrits', href: '/espace/participants', icon: Users },
        { label: 'Vérifier une attestation', href: '/verification', icon: BadgeCheck },
      ],
    },
  ],
  chef_departement: [
    general,
    {
      title: 'Département',
      items: [
        { label: 'Manifestations du département', href: '/espace/manifestations', icon: CalendarRange },
        { label: 'Avis à émettre', href: '/espace/validations', icon: ClipboardCheck },
      ],
    },
  ],
  admin: [
    general,
    {
      title: 'Supervision',
      items: [
        { label: 'Toutes les manifestations', href: '/espace/manifestations', icon: CalendarRange },
        { label: 'Inscriptions', href: '/espace/participants', icon: Users },
        { label: 'Contrôle de présence', href: '/espace/presence', icon: ScanLine },
      ],
    },
    future,
  ],
  service_manifestations: [
    { title: 'Général', items: [overview, notifications] },
    {
      title: 'Manifestations',
      items: [
        { label: 'Propositions et programme', href: '/espace/manifestations', icon: CalendarRange },
        { label: 'Inscriptions', href: '/espace/participants', icon: Users },
      ],
    },
  ],
}

export const allRoles = Object.keys(roleLabels) as Role[]
