import type { Role } from './types'

/**
 * Comptes de démonstration créés par le jeu de données (backend/prisma/seed.ts).
 * Uniquement des adresses fictives ; le mot de passe de démonstration est commun et documenté dans le README.
 * Ce sélecteur ne fait que pré-remplir le formulaire : l'authentification et les rôles restent vérifiés par le serveur.
 */
export const DEMO_PASSWORD = 'demo1234'

export const demoAccounts: Array<{ role: Role; email: string; name: string; label: string }> = [
  { role: 'organisateur', email: 'a.bouzid@univ-annaba.dz', name: 'Dr. Amina Bouzid', label: 'Organisateur' },
  { role: 'directeur_labo', email: 'n.farah@univ-annaba.dz', name: 'Pr. Nabil Farah', label: 'Directeur de laboratoire (N4)' },
  { role: 'chef_departement', email: 'chef.info@univ-annaba.dz', name: 'Dr. Hocine Djellab', label: 'Chef de département (N1)' },
  { role: 'doyen', email: 'doyen.fsi@univ-annaba.dz', name: 'Pr. Samir Boukhalfa', label: 'Doyen – N2' },
  { role: 'rectorat', email: 'vrpg@univ-annaba.dz', name: 'Pr. Mohamed Laouar', label: 'Rectorat – N3' },
  { role: 'president_comite', email: 'k.benmerzoug@univ-annaba.dz', name: 'Pr. Karima Benmerzoug', label: 'Président du comité scientifique' },
  { role: 'evaluateur', email: 'r.hamdi@univ-annaba.dz', name: 'Dr. Rachid Hamdi', label: 'Évaluateur' },
  { role: 'evaluateur', email: 's.laurent@univ-lyon.fr', name: 'Dr. Sophie Laurent', label: 'Évaluatrice externe (Lyon)' },
  { role: 'auteur', email: 'w.mansouri@univ-guelma.dz', name: 'Dr. Walid Mansouri', label: 'Auteur externe (Guelma)' },
  { role: 'participant', email: 'y.merabet@univ-annaba.dz', name: 'Yacine Merabet', label: 'Participant / auteur' },
  { role: 'agent_ats', email: 'n.belaid@univ-annaba.dz', name: 'Mme Nesrine Belaid', label: 'Agent ATS (accueil)' },
  { role: 'admin', email: 'admin@univ-annaba.dz', name: 'Administrateur', label: 'Administrateur' },
]
