import type { Role } from './types'

/**
 * Comptes de démonstration créés par le jeu de données (backend/prisma/seed.ts).
 * Uniquement des identifiants fictifs (matricule pour les étudiants, e-mail pour le personnel) ; le mot de passe de démonstration est commun et documenté dans le README.
 * Ce sélecteur ne fait que pré-remplir le formulaire : l'authentification et les rôles restent vérifiés par le serveur.
 */
export const DEMO_PASSWORD = 'demo1234'

export type LoginKind = 'etudiant' | 'personnel'

export const demoAccounts: Array<{ role: Role; kind: LoginKind; identifier: string; name: string; label: string }> = [
  { role: 'organisateur', kind: 'personnel', identifier: 'a.bouzid@univ-annaba.dz', name: 'Dr. Amina Bouzid', label: 'Organisateur' },
  { role: 'directeur_labo', kind: 'personnel', identifier: 'n.farah@univ-annaba.dz', name: 'Pr. Nabil Farah', label: 'Directeur de laboratoire (N4)' },
  { role: 'chef_departement', kind: 'personnel', identifier: 'chef.info@univ-annaba.dz', name: 'Dr. Hocine Djellab', label: 'Chef de département (N1)' },
  { role: 'doyen', kind: 'personnel', identifier: 'doyen.fsi@univ-annaba.dz', name: 'Pr. Samir Boukhalfa', label: 'Doyen – N2' },
  { role: 'rectorat', kind: 'personnel', identifier: 'vrpg@univ-annaba.dz', name: 'Pr. Mohamed Laouar', label: 'Rectorat – N3' },
  { role: 'president_comite', kind: 'personnel', identifier: 'k.benmerzoug@univ-annaba.dz', name: 'Pr. Karima Benmerzoug', label: 'Président du comité scientifique' },
  { role: 'evaluateur', kind: 'personnel', identifier: 'r.hamdi@univ-annaba.dz', name: 'Dr. Rachid Hamdi', label: 'Évaluateur' },
  { role: 'evaluateur', kind: 'personnel', identifier: 's.laurent@univ-lyon.fr', name: 'Dr. Sophie Laurent', label: 'Évaluatrice externe (Lyon)' },
  { role: 'auteur', kind: 'personnel', identifier: 'w.mansouri@univ-guelma.dz', name: 'Dr. Walid Mansouri', label: 'Auteur externe (Guelma)' },
  { role: 'participant', kind: 'etudiant', identifier: '202300471826', name: 'Yacine Merabet', label: 'Étudiant (matricule)' },
  { role: 'agent_ats', kind: 'personnel', identifier: 'n.belaid@univ-annaba.dz', name: 'Mme Nesrine Belaid', label: 'Agent ATS (accueil)' },
  { role: 'admin', kind: 'personnel', identifier: 'admin@univ-annaba.dz', name: 'Administrateur', label: 'Administrateur' },
]
