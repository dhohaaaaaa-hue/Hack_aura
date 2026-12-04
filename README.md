# R6 — Manifestations scientifiques

Plateforme qui fait vivre une manifestation universitaire de bout en bout : proposition et validation de l’événement (faculté N2 puis rectorat N3), page publique générée automatiquement, appel à communications avec évaluation en double aveugle, inscriptions payantes (passerelle simulée), badges et attestations avec QR Code vérifiable, puis actes.

Deux applications **séparées** servies par le même serveur :

| | URL | Rôle |
|---|---|---|
| **Site public** | `/` | Liste des manifestations, page de chaque événement (FR/EN), inscription sans compte, paiement, suivi, vérification des documents |
| **Tableau de bord** | `/dashboard/` | Espace privé de tous les profils, avec **une seule page de connexion** |
| API + Swagger | `/api/docs` | Documentation OpenAPI, y compris le mock de paiement |

## Installation en une commande

Prérequis : Node.js ≥ 22.5.

```bash
npm run demo
```

Cette commande installe les dépendances, construit le tableau de bord, génère la base de démonstration et démarre le serveur sur http://localhost:3000.

Avec Docker (et MailHog pour consulter les e-mails sur http://localhost:8025) :

```bash
docker compose up --build
```

Autres commandes : `npm test` (tests), `npm run seed` (réinitialise la base ; arrêtez le serveur avant), `npm run dev:dashboard` (développement du tableau de bord avec rechargement à chaud).

## Identifiants

Une seule page de connexion accepte deux formats d’identifiant :

- **Étudiants** : matricule = **année d’inscription + 8 chiffres aléatoires**, par exemple `202348291037` (promotion 2023). La base de démonstration contient 281 étudiants, promotions 2019 à 2025.
- **Enseignants, personnels et membres externes** : **adresse e-mail**, par exemple `k.benali@univ-demo.dz`. Les adresses des 40 enseignants sont générées sous la forme `initiale.nom@univ-demo.dz`.

Les participants externes s’inscrivent **sans compte** depuis la page publique. Les auteurs externes peuvent créer un compte, et les membres externes du comité activent leur espace via un lien d’invitation.

### Comptes de démonstration (mot de passe : `demo1234`)

| Profil | Identifiant |
|---|---|
| N4 Directeur de laboratoire (organisateur) | `k.benali@univ-demo.dz` |
| A2 Enseignante, présidente du comité CIIA | `a.haddad@univ-demo.dz` |
| A2 Enseignant évaluateur | `y.mansouri@univ-demo.dz` |
| Évaluateur externe | `m.taleb@uhp-demo.dz` |
| Auteure externe | `s.laurent@ims-demo.org` |
| N2 Doyen | `r.bouzid@univ-demo.dz` |
| N3 Rectorat | `l.amrani@univ-demo.dz` |
| N1 Chef de département | `n.ferhat@univ-demo.dz` |
| A3 Personnel ATS (contrôle des badges) | `s.kaci@univ-demo.dz` |
| A1 Étudiante | `202348291037` |

Les comptes sont aussi proposés en un clic sur la page de connexion.

## Jeu de données

- **CIIA 2027**, conférence internationale en cours d’appel : 4 thèmes, comité de 6 membres (dont 2 externes), 12 soumissions de 3 établissements, 30 inscrits répartis sur les 3 catégories.
- Un **séminaire** déjà clôturé, avec programme, présences et attestations, pour démontrer les actes, l’archivage BIB/ASJP et le rapport final.
- Un **workshop** en attente de l’avis de la faculté (N2).

## Scénario de démo imposé (≈ 7 min)

1. `k.benali@…` → **Proposer une manifestation** : choisir « Journée d’étude ». La validation s’affiche en temps réel, le brouillon s’enregistre automatiquement et la salle est vérifiée auprès de R13. Puis **Soumettre la proposition**.
2. `r.bouzid@…` (N2) → dossier → avis motivé favorable. Un refus renvoie le dossier à l’organisateur avec le motif.
3. `l.amrani@…` (N3) → budget alloué et code budgétaire → **la page publique apparaît** sur `/`.
4. Organisateur → onglet **Comité** : ajouter la présidente, des évaluateurs internes et externes (un membre externe reçoit une invitation).
5. `s.laurent@ims-demo.org` → sur la page publique, **Soumettre une communication** → numéro et accusé de réception en PDF.
6. Présidente → **Tableau du président** → *Clôturer l’appel et assigner* : 2 évaluateurs par soumission, aucun du même établissement qu’un auteur.
7. Évaluateur → **Mes évaluations** : la fiche ne montre ni les auteurs ni leurs affiliations ; la note pondérée est calculée automatiquement.
8. Présidente → **Accepter** : l’auteur reçoit la décision et le rapport anonymisé.
9. Page publique → **S’inscrire** → passerelle simulée → *Refuser* (l’inscription reste en attente), puis réinscription avec le même e-mail (même référence, pas de doublon) → *Autoriser* → reçu et badge.
10. `s.kaci@…` → **Contrôle des badges** (caméra du téléphone ou saisie du code) → accès autorisé.
11. Organisateur → **Clôture et actes** → attestation délivrée → vérification sur `/verify/{code}` (QR Code).

Ce même scénario est rejoué automatiquement par `server/test/scenario.test.js`.

## Couverture du cahier des charges

| Exigence | Où |
|---|---|
| EV-01 Proposition, validation temps réel, brouillon sauvegardé | Tableau de bord › Proposer une manifestation |
| EV-02 Circuit N2 → N3, avis motivé, code budgétaire, refus avec motif | Fiche manifestation (doyen, rectorat) |
| EV-03 Comité interne et externe, invitation | Onglet Comité |
| EV-04 Page publique après N3, sans connexion, FR/EN | `/e/{slug}` |
| EV-05 *(bonus)* Disponibilité des salles R13 | Formulaire (mock R13) |
| EV-06 *(bonus)* Programme construit à partir des acceptés | Onglet Programme, puis page publique |
| CO-01 Soumissions refusées après la date limite | Contrôle côté serveur |
| CO-02 Soumission avec PDF, numéro et accusé | `/dashboard/submit/{id}` |
| CO-03 Assignation automatique (N configurable, charge équilibrée, conflits exclus) | `services/assignment.js` + clôture automatique |
| CO-04 Double aveugle côté serveur, y compris dans l’API | `/api/reviews/{id}` (liste blanche de champs) |
| CO-05 Critères pondérés, commentaires aux auteurs et confidentiel | Grille d’évaluation |
| CO-06 Tableau du président, décisions, relances | `/dashboard/events/{id}/evaluation` |
| CO-07 Décision et rapport anonymisé (PDF) | Espace auteur |
| CO-08 *(bonus)* Version révisée liée à l’originale | Espace auteur |
| IN-01 Tarif selon la catégorie | Formulaire d’inscription public |
| IN-02 Paiement simulé, échec sans doublon, webhook idempotent | `/mock/gateway`, `/api/payments/webhook` |
| IN-03 Reçu PDF (montant, date, transaction) | Suivi de l’inscription |
| IN-04 Badge PDF + QR, scan ATS | Contrôle des badges |
| IN-05 Attestation PDF + QR, page de vérification | `/verify/{code}` |
| IN-06 *(bonus)* Export CSV, présents / inscrits | Onglet Inscriptions |
| IN-07 *(bonus)* Hébergement avec quota | Formulaire d’inscription |
| PO-01..04 *(bonus)* Livre d’actes, BIB, ASJP, rapport final | Onglet Clôture et actes |

## Architecture

```
server/        Node.js + Express, SQLite (node:sqlite)
  src/routes/  API REST (auth, events, submissions/reviews, registrations/payments, misc, mocks)
  src/services/ règles métier : assignment, payments, pdf, scoring, events, notify, audit, security
  src/site/    site public rendu côté serveur (avec micro-cache)
  openapi.yaml documentation de l’API
  test/        tests node:test (unitaires + scénario de bout en bout)
dashboard/     React 18 + TypeScript + Vite (application séparée, servie sous /dashboard)
docs/schema.md schéma de la base de données
```

**Sécurité** : cookie de session httpOnly (JWT) ; mots de passe hachés (bcrypt) ; droits contrôlés côté serveur selon la matrice RBAC (`rbac.js`) ; PDF des soumissions servis par URL signée HMAC valable 10 minutes ; webhook de paiement signé ; aucune donnée de carte saisie ; journal horodaté de toutes les validations, décisions, paiements et pointages.

**Notifications** : in-app, plus e-mail si `SMTP_HOST` est défini (MailHog dans `docker-compose.yml`).

**Variables d’environnement** : `PORT`, `BASE_URL` (utilisée dans les QR Codes), `JWT_SECRET`, `URL_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `DB_FILE`, `UPLOAD_DIR`.
