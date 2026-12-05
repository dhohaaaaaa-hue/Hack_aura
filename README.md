# R6 — Manifestations scientifiques (UBMA)

Plateforme de gestion des manifestations scientifiques de l’Université Badji Mokhtar – Annaba : proposition et validation des événements (avis du directeur de laboratoire, décision du doyen, validation finale du Rectorat), page publique, appel à communications avec évaluation en double aveugle, inscriptions avec paiement simulé, badges QR, contrôle des présences, attestations vérifiables, hébergement (M6) et actes/archivage (M7).

| Application | Technologies | Port |
|---|---|---|
| `frontend/` | Next.js 16, React 19, TypeScript, Tailwind 4, shadcn/ui, Lucide, Recharts | 3000 |
| `dashboard/` | Tableau de bord de pilotage : application Next.js 16 séparée (`basePath` `/dashboard`), mêmes API, base et session | 3001 |
| `backend/` | Node 22, Express 5, Prisma 7, PostgreSQL 16, Zod 4, OpenAPI/Swagger | 4000 |
| MailHog | Boîte de réception de test (tous les e-mails de la plateforme) | 8025 |

Le frontend appelle l’API sur le même domaine (`/api/*`, réécrit par Next vers le backend) : aucun secret ni identifiant de base n’est présent côté navigateur.

## Démarrage sans Docker (Linux : Node.js 22, pnpm, PostgreSQL 16)

```bash
./scripts/setup-local.sh     # une fois : crée la base r6, installe, migre, charge la démo
./scripts/dev.sh             # lance l'API, le site et le tableau de bord (Ctrl+C pour arrêter)
```

- Plateforme : http://localhost:3000 — tableau de bord : http://localhost:3000/dashboard
- API et documentation Swagger : http://localhost:4000/api/docs
- `./scripts/setup-local.sh --reset` recharge le jeu de démonstration. Avec une base existante, passez `DATABASE_URL=postgresql://…` au script.
- Sans serveur SMTP, les e-mails sont seulement journalisés dans la console de l'API (les notifications restent visibles dans l'application).

La correspondance complète entre le cahier des charges (PDF) et le code est dans [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md).

## Démarrage rapide (Docker)

```bash
cp .env.example .env    # puis remplacez POSTGRES_PASSWORD et JWT_SECRET
docker compose up --build
```

- Plateforme : http://localhost:3000
- Tableau de bord de pilotage : http://localhost:3000/dashboard
- API et documentation Swagger : http://localhost:4000/api/docs
- E-mails envoyés (MailHog) : http://localhost:8025

Au premier démarrage, l’API applique les migrations puis charge le jeu de démonstration **si la base est vide** (les redémarrages suivants conservent les données). `SEED_DEMO_DATA=false` désactive ce chargement.

## Déploiement Supabase + Vercel

Base PostgreSQL sur Supabase (schéma complet : [`supabase/schema.sql`](supabase/schema.sql)), application en 3 projets Vercel (`backend`, `frontend`, `dashboard`), fichiers stockés dans la base. Pas à pas : [`supabase/README.md`](supabase/README.md).

## Mise en ligne gratuite (lien public)

Le dépôt contient un Blueprint Render (`render.yaml`) : un service web gratuit qui regroupe le site, le tableau de bord et l’API (`Dockerfile.render`, démarrage par `deploy/start-all.sh`), et une base PostgreSQL gratuite.

1. Créez un compte sur https://render.com avec votre compte GitHub et autorisez l’accès au dépôt.
2. **New → Blueprint**, choisissez ce dépôt et la branche `main`, puis **Apply**.
3. Au premier démarrage, l’API applique les migrations et charge les comptes de démonstration. L’adresse publique (`https://….onrender.com`) s’affiche en haut du service ; le tableau de bord est à `/dashboard`.

Chaque `git push` sur la branche redéploie automatiquement à la même adresse. Plan gratuit : le service s’endort après 15 minutes sans visite (premier chargement ensuite d’environ une minute) et la base gratuite expire au bout de 30 jours. Le secret JWT est généré par Render ; aucun secret n’est dans le dépôt.

## Développement local

Prérequis : Node.js 22, pnpm, PostgreSQL 16.

```bash
# API
cd backend
cp .env.example .env              # adaptez DATABASE_URL et JWT_SECRET
npm ci
npx prisma migrate deploy
npm run db:seed                   # jeu de démonstration sur une base VIDE (refusé si la base contient des comptes)
# SEED_ALLOW_RESET=true npm run db:seed   # efface puis recharge — base de développement uniquement
npm run dev                       # http://localhost:4000

# Frontend (autre terminal)
cd frontend
pnpm install
pnpm dev                          # http://localhost:3000 (BACKEND_URL=http://localhost:4000 par défaut)

# Tableau de bord (troisième terminal)
cd dashboard
pnpm install
pnpm dev                          # port 3001, ouvert via http://localhost:3000/dashboard (DASHBOARD_URL=http://localhost:3001 par défaut)
```

## Comptes et connexion

Les comptes sont dans la table `User`. Chaque compte a un **profil** en base et un **matricule unique** ; à la connexion, le serveur cherche l’identifiant en base, lit le profil et ouvre l’espace correspondant : le rôle n’est jamais pris du navigateur. Les rôles par manifestation (président scientifique, évaluateur, auteur) s’ajoutent au profil, comme le prévoit le cahier des charges (une même personne peut évaluer pour une manifestation et être auteur dans une autre).

| Matricule | Format | Exemple |
|---|---|---|
| Étudiant | année académique (4 chiffres) + 8 chiffres | `202300471826` |
| Enseignant, directeur, doyen, rectorat | `ENS` + 8 chiffres | `ENS47449754` |
| Agent ATS, service des manifestations | `ATS` + 8 chiffres | `ATS86944258` |
| Compte externe (évaluateur, auteur) | `EXT` + 8 chiffres | `EXT19130068` |
| Administrateur | `ADM` + 8 chiffres | `ADM54858665` |

La base impose ces règles (contraintes `CHECK` et index uniques) : matricule obligatoire, unique et au bon format ; e-mail unique et obligatoire pour tout compte non étudiant. Les matricules sont tirés au hasard à la création (inscription, invitation au comité, jeu de données), en évitant les doublons.

- **Étudiants** : connexion par matricule.
- **Personnel et comptes externes** : connexion par e-mail **ou** par matricule.
- Il n’y a ni compte de démonstration dans l’interface, ni mot de passe commun : la page « Connectez-vous à votre espace » ne propose que l’identifiant et le mot de passe.

### Comptes du jeu de données (un par profil)

Le jeu de données crée un compte dédié pour chacun des 12 profils, plus le service des manifestations, chacun avec **son propre mot de passe aléatoire** et son matricule. Identifiants et mots de passe sont écrits dans `backend/seed-accounts.local.json` (droits 600, ignoré par git et par Docker) ; ils n’apparaissent nulle part dans l’interface. Les 13 comptes de référence sont en tête du fichier :

| Profil | Identifiant |
|---|---|
| Organisateur | `a.bouzid@univ-annaba.dz` |
| Directeur de laboratoire | `n.farah@univ-annaba.dz` |
| Chef de département | `chef.info@univ-annaba.dz` |
| Doyen (FSI) | `doyen.fsi@univ-annaba.dz` |
| Président du rectorat | `vrpg@univ-annaba.dz` |
| Président scientifique (comité CIIA 2027) | `k.benmerzoug@univ-annaba.dz` |
| Évaluateur | `r.hamdi@univ-annaba.dz` |
| Évaluatrice externe (Lyon) | `s.laurent@univ-lyon.fr` |
| Auteur externe (Guelma) | `w.mansouri@univ-guelma.dz` |
| Étudiant | matricule `202300471826` |
| Agent ATS | `n.belaid@univ-annaba.dz` |
| Administrateur | `admin@univ-annaba.dz` |
| Service des manifestations | `service.manifestations@univ-annaba.dz` |

Pour une démonstration en ligne (Docker, Render), fixez un mot de passe commun **avant le premier démarrage** avec la variable `SEED_PASSWORD` (Render la demande à la création du Blueprint ; elle n’est jamais dans le dépôt). Le jeu de données contient aussi 21 étudiants, d’autres enseignants et deux comptes externes supplémentaires. Un même compte peut cumuler plusieurs espaces : le menu du profil propose « Changer d’espace ».

### Base de données existante (Neon ou autre PostgreSQL)

La plateforme se branche sur une base PostgreSQL existante par la seule variable `DATABASE_URL` (Neon : chaîne de connexion avec `?sslmode=require`). Les évolutions du schéma passent **uniquement par des migrations Prisma additives** (`npx prisma migrate deploy`) : ajout de colonnes, de valeurs d’énumération et de contraintes, avec reprise des données existantes (par exemple un matricule est attribué aux comptes qui n’en avaient pas). Aucune table n’est supprimée ni recréée.

**Ne lancez jamais le jeu de données sur une base qui contient des données réelles** : il vide toutes les tables. Le script refuse de s’exécuter dès que la table `User` contient un compte, sauf `SEED_ALLOW_RESET=true` (base de développement ou de test uniquement).

## Circuit de validation d’une proposition

| Étape | Statut affiché | Qui agit | Notifications (stockées en base : destinataire, manifestation, titre, message, date, lu/non lu, type) |
|---|---|---|---|
| Rédaction | Brouillon | Organisateur (ou directeur de laboratoire) | — |
| Soumission | En attente de l’avis du directeur de laboratoire | Directeur du laboratoire porteur : consulte le dossier et dépose son avis officiel (PDF, favorable / avec réserves / défavorable) | Directeur du laboratoire (avis demandé) ; organisateur (accusé) |
| Avis déposé (ou pas de directeur concerné : laboratoire « Autre », proposition du directeur lui-même) | En attente de la décision du doyen | Doyen de la faculté : lit l’avis, **accepte la demande**, ou la **refuse** avec un motif | Doyen (décision attendue) ; Président du rectorat et service des manifestations (**pour information**) ; organisateur |
| Acceptée par le doyen | En attente du rectorat | Président du rectorat : validation finale (budget alloué, code budgétaire) ou refus motivé | Rectorat (validation demandée) ; organisateur |
| Validation finale | Validée et publiée | — | Organisateur, doyen, service des manifestations |
| Refus (doyen ou rectorat) | Refusée (motif affiché dans « Mes manifestations ») | Organisateur : corrige et soumet de nouveau | Organisateur (avec le motif) ; directeur du laboratoire ; doyen si le refus vient du Rectorat |

- **Règle d’un mois** : une proposition doit être soumise au moins un mois calendaire avant le début (début le 10 février → soumission au plus tard le 10 janvier). Le formulaire l’indique sous la date de début et bloque le bouton ; le serveur refuse aussi (`422 SUBMISSION_TOO_LATE`, message en français). Un brouillon reste enregistrable.
- **Budget détaillé** : le budget est saisi par postes (hébergement, restauration, transport, honoraires, impression, logistique, autre) ; le total constitue le budget demandé.
- **Fiche de proposition PDF** : boutons « Télécharger PDF » et « Imprimer » au récapitulatif du formulaire (le dossier est enregistré juste avant, le PDF reflète donc la dernière version) et sur la fiche de la manifestation. Contenu : identification, objectifs et thématiques, budget détaillé et total, budget alloué et code budgétaire, pièces jointes, circuit de validation horodaté, cadres de visa. Accessible à l’organisateur, au doyen, au Rectorat, au service des manifestations et au chef du département concerné (`GET /api/events/:id/proposal.pdf`).
- Seule une manifestation validée par le Rectorat apparaît sur l’accueil et la liste publique.

## Liste des inscrits, présence et attestations

« Inscriptions reçues » liste pour chaque inscrit : nom, matricule (ou « Sans compte » pour un participant externe inscrit sans compte), e-mail, établissement, catégorie, référence et date d’inscription, statut, présence et attestation. L’organisateur (ou l’agent ATS) coche la présence de chaque participant confirmé ; elle est enregistrée en base (`Attendance`, méthode `MANUAL`, en plus du scan des badges). « Générer les attestations » ne produit un PDF (nom, manifestation, dates, université, QR de vérification), relié à l’inscription en base, **que pour les participants marqués présents**, et seulement après la fin de la manifestation. Une présence ne peut plus être retirée une fois l’attestation délivrée.

Cartes de test de la passerelle simulée : `4242 4242 4242 4242` (accepté), `4000 0000 0000 0002` (refusé, fonds insuffisants), `4000 0000 0000 0119` (sans réponse puis échec).

## Règles d’inscription, de badge et d’attestation

| Règle | Détail (toujours vérifié par le serveur) |
|---|---|
| Tarif négocié | Chaque catégorie a un tarif de base et, si l’organisateur le souhaite, des bornes min/max. Le participant ajuste son tarif avec « − / + » par pas de 10 DA (saisie manuelle en multiples de 10). Le serveur refuse un tarif hors bornes ou non multiple de 10 et recalcule le montant : un montant envoyé par le navigateur n’est jamais repris. |
| Tarif affiché | L’inscription conserve tarif de base, tarif négocié et écart. Page d’inscription, reçu et badge affichent « Tarif : 1 500 DA (−200) » (signe toujours indiqué, rien si l’écart est nul). Le montant payé est le tarif négocié. |
| Badge unique | Un seul badge par inscription : index unique `(kind, registrationId)` et création `INSERT … ON CONFLICT DO NOTHING`, quel que soit le nombre de paiements, de nouveaux essais ou de clics. « Mon badge » n’affiche que les inscriptions de la personne connectée. |
| Attestation | Disponible seulement après la fin de la manifestation (dernier jour à l’heure de fin, dans le fuseau de la manifestation, `Africa/Algiers` par défaut) et pour les participants présents. Avant : bouton désactivé « Disponible après la fin de l’événement » et réponse 403 du serveur, sans génération de PDF. |
| Laboratoire « Autre » | Le formulaire de proposition propose « Autre (écrire) » ; le nom saisi est enregistré et affiché comme structure organisatrice (tableaux de bord, page publique, attestation). |

## Scénario du jury (22 étapes)

Le scénario officiel est automatisé deux fois :

1. **Via l’API** (`backend/test/scenario.test.ts`), dans la suite de tests : `cd backend && npm test`.
2. **Dans un vrai navigateur, à travers l’interface** (`e2e/jury-scenario.mjs`, Playwright) :

   ```bash
   cd backend && npm ci && cd ../e2e    # le script génère son PDF de test avec pdfkit (backend)
   npm install && npx playwright install chromium
   node jury-scenario.mjs http://localhost:3000     # API et frontend démarrés, base de démonstration chargée
   ```

   Chaque étape produit une capture dans `e2e/out/` et le bilan dans `e2e/out/results.json`. Le script crée ses propres données (titres suffixés) : il peut être rejoué sans réinitialiser la base. À l’étape 21, il vérifie que l’attestation est verrouillée, puis avance la date de fin de sa manifestation dans la base (`E2E_DATABASE_URL`, par défaut la base locale) pour simuler la clôture.

| # | Étape | Écran |
|---|---|---|
| 1–2 | L’organisatrice crée une journée d’étude et la soumet | Espace › Nouvelle proposition |
| 2 bis | Le directeur du laboratoire dépose son avis officiel (PDF) | Espace › Avis à émettre |
| (bonus) | Le chef de département émet un avis consultatif | Espace › Avis à émettre |
| 3 | Le doyen télécharge l’avis et accepte la demande | Espace › Demandes à accepter |
| 4 | Le Rectorat valide définitivement, fixe le budget alloué et le code budgétaire | Espace › Demandes à valider |
| 5 | La page publique est accessible sans compte | `/manifestations/<slug>` |
| (préparation) | Comité de 5 membres dont 2 externes, publication de l’appel | Fiche de la manifestation |
| 6 | Un auteur externe soumet un PDF (numéro unique + accusé de réception) | Espace › Nouvelle soumission |
| 7–8 | Deux évaluateurs éligibles sont affectés automatiquement (aucun de l’établissement des auteurs) | Espace › Comité scientifique |
| 9 | Les évaluateurs ne voient ni les auteurs ni leurs établissements (PDF anonymisé) | Espace › Articles assignés |
| 10 | Les évaluateurs notent la grille pondérée | Formulaire d’évaluation |
| 11 | Le président accepte la communication | Espace › Comité scientifique |
| 12 | L’auteur télécharge le rapport anonymisé (Évaluateur A/B) | Espace › Mes soumissions |
| 13 | Un participant s’inscrit sans compte et négocie son tarif (−20 DA) | `/manifestations/<slug>/inscription` |
| 14 | Premier paiement refusé, l’inscription est conservée | Étape Paiement |
| 15–16 | Second paiement accepté, sans double débit (double clic compris) | Étape Paiement |
| 17–18 | Reçu PDF et badge QR téléchargés | Étape Confirmation |
| 19–20 | L’agent ATS enregistre la présence, un second passage est détecté | Espace › Contrôle des présences |
| 21 | Attestation verrouillée avant la fin, puis téléchargée par le participant présent | Fiche de la manifestation / Confirmation |
| 22 | Vérification publique de l’attestation, sans données privées | `/verification?code=…` |

## Tableau de bord de pilotage (`/dashboard`)

Application séparée du site (dossier `dashboard/`, son propre build et son propre conteneur), mais **connectée à la plateforme** : le site relaie `/dashboard` vers elle sur la même origine, donc elle partage le cookie de session, l’API `/api` et la base PostgreSQL. Il n’y a qu’une connexion : un visiteur non connecté est envoyé sur `/connexion?next=/dashboard`, puis revient au tableau de bord. Le lien « Pilotage & indicateurs » apparaît dans le menu de l’espace pour les rôles concernés.

Tous les indicateurs sont calculés par le serveur (`GET /api/dashboard/overview`) à partir du rôle actif **en base** ; le navigateur n’envoie jamais de rôle ni de périmètre. Le filtre par faculté ne peut que restreindre le périmètre.

Accès : **réservé aux profils de pilotage du cahier des charges (§ 3) — chef de département, doyen (faculté), Rectorat — et à l’administrateur**. Les organisateurs, directeurs de laboratoire, comités, ATS, auteurs et participants reçoivent un refus (403) et travaillent dans leur espace de la plateforme.

| Profil | Périmètre | Objectifs annuels |
|---|---|---|
| Rectorat / administrateur | Toute l’université | **Gère** |
| Doyen (faculté) | Sa faculté | Consulte |
| Chef de département | Son département, lecture seule | Consulte |

Pages :
- **Vue d’ensemble** : indicateurs (manifestations, participants, présence, soumissions, recettes, délais de décision du doyen et du Rectorat), graphiques, dossiers en attente de décision, objectifs.
- **Manifestations** : liste filtrable, export CSV, rapport final PDF (PO-04) des manifestations terminées.
- **Inscriptions et négociations** : chaque inscription (étudiants avec matricule compris) avec catégorie, tarif de base, tarif négocié et écart, paiement et échecs, présence, attestation ; statistiques de négociation par catégorie ; filtres et export CSV.
- **Enseignants** : chaque enseignant ou directeur de laboratoire qui a proposé une manifestation, avec les inscriptions de chacune.
- **Historique** : toutes les actions horodatées du périmètre — avis du laboratoire, décisions du doyen et du Rectorat (budget alloué, code budgétaire), décisions du comité, inscriptions, paiements réussis ou échoués, présences, attestations.
- **Évaluation scientifique, Présences, Finances, Objectifs annuels.**

Le tableau de bord du président (CO-06 : avancement, notes, relance des évaluateurs en retard) est dans l’espace **Comité** de la plateforme (bouton « Relancer les retardataires », `POST /api/dashboard/committee/:eventId/remind`). Les décisions elles-mêmes restent dans les espaces de la plateforme.

## Modules

| Module | Contenu |
|---|---|
| M1 Manifestations et validation | Dossier en 4 étapes, pièces justificatives, circuit avis du laboratoire (PDF) → doyen → Rectorat avec historique horodaté, demandes de corrections, refus motivé, avis consultatif du chef de département, budget alloué et code budgétaire |
| M2 Pages publiques | Accueil (chiffres réels), agenda, page de chaque manifestation, inscription et vérification, métadonnées SEO |
| Langues | Site public en français, anglais et arabe (droite à gauche) : sélecteur dans l’en-tête, choix mémorisé dans le cookie `r6-lang`, `?lang=en` accepté sur la fiche. Les espaces connectés restent en français ; le contenu des manifestations est affiché dans sa langue de saisie (titre anglais quand il existe) |
| M3 Appel à communications et évaluation | Comité (membres internes/externes, invitations), critères pondérés, soumission PDF anonymisée (métadonnées supprimées), affectation automatique avec conflits d’intérêts, double aveugle, décisions, versions révisées, rapport anonymisé |
| M4 Inscriptions et paiement | 4 catégories tarifaires, inscription avec ou sans compte, passerelle CIB/Edahabia simulée avec clé d’idempotence, historique des tentatives, reçu PDF |
| M5 Badges, présences, attestations | Badge PDF avec QR, scan caméra (BarcodeDetector ou jsQR) ou saisie, anti-doublon, attestations PDF avec QR, vérification publique, export CSV, rapport final |
| M6 Hébergement (bonus) | Hébergements partenaires, réservations liées aux inscriptions, validation et taux d’occupation |
| M7 Actes et archivage (bonus) | DOI, génération des actes (PDF, BibTeX), dépôts BIB/ASJP simulés |

## Sécurité

- Session par cookie `httpOnly` (`SameSite=Lax`, `Secure` en production) signée par JWT et adossée à une table de sessions révocables ; changement ou réinitialisation de mot de passe = révocation des autres sessions.
- Mots de passe hachés avec bcrypt (coût 12) ; politique de mot de passe vérifiée par le serveur.
- Protection CSRF : en-tête `X-R6-Client` exigé sur toute requête modifiante.
- Contrôle d’accès côté serveur sur chaque route (rôle actif de la session, rattachement à la faculté, au laboratoire ou au comité). Le rôle envoyé par le navigateur n’est jamais pris en compte sans vérification.
- Validation de toutes les entrées avec Zod ; erreurs normalisées `{ error: { code, message, details } }`.
- Limitation des tentatives de connexion échouées (10 par IP sur 15 minutes, configurable) et des demandes de réinitialisation (5 par IP sur 15 minutes) ; réponse identique que le compte existe ou non.
- Fichiers stockés hors du dossier public ; les manuscrits sont servis par **URL signée (HMAC) et temporaire (5 min)** émise après contrôle d’accès (`GET /api/submissions/{id}/file-url` puis `/api/files/{jeton}`) ; le jeton ne contient ni chemin ni identité. PDF vérifiés (signature `%PDF-`) et anonymisés pour les évaluateurs (l’URL d’un évaluateur pointe vers la copie anonymisée).
- Page publique : réponses anonymes en cache 30 s (pic d’inscriptions), jamais celles d’un utilisateur connecté.
- Paiement : aucun numéro de carte stocké (seuls les 4 derniers chiffres simulés), clé d’idempotence contre les doubles débits.
- Accès sans compte par jeton aléatoire, dont seul le hachage est conservé.
- Vérification publique des documents : titulaire masqué (« Lina H. »), aucune adresse ni établissement exposés.
- Journal d’audit des actions sensibles ; en-têtes de sécurité via Helmet (API) et, sur le site et le tableau de bord, CSP limitée à l’origine, `X-Frame-Options: DENY`, `nosniff`, HSTS, `Permissions-Policy` (caméra réservée au scan des badges).
- Dépendances de production auditées : `npm audit --omit=dev` (API) et `pnpm audit --prod` (site, tableau de bord) ne signalent aucune vulnérabilité.

## Qualité

| Commande | Dossier | Contenu |
|---|---|---|
| `npm test` | `backend/` | 121 tests (Vitest + Supertest) dont le scénario du jury, les critères d’acceptation du CDC (`test/requirements.test.ts`), le double aveugle vérifié sur tout le jeu de démonstration (`test/double-blind.test.ts`), les bonus M6/M7 (`test/bonus.test.ts`) et les comptes, matricules, circuit doyen → Rectorat, règle d’un mois, fiche PDF, présence et attestations (`test/workflow-r6.test.ts`), sur une base `r6_test` dédiée |
| `npm run lint` / `npm run typecheck` | `backend/` | ESLint (typescript-eslint) et TypeScript strict |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | `frontend/`, `dashboard/` | ESLint (config Next), TypeScript, build de production |
| `node e2e/jury-scenario.mjs` | racine | Scénario du jury dans Chromium |
| `node e2e/a11y-mobile.mjs` | racine | 30 pages (publiques FR/EN/AR et espaces de 9 profils) à 360 px : aucun débordement, aucune violation axe-core WCAG 2.1 A/AA, aucune erreur JavaScript |

Les deux scripts `e2e/` demandent l’API et le site démarrés (`./scripts/dev.sh`) et le jeu de démonstration chargé ; ils lisent les mots de passe dans `backend/seed-accounts.local.json` (ou `E2E_PASSWORD` si le jeu a été chargé avec `SEED_PASSWORD`). Installez leurs dépendances une fois avec `cd e2e && npm install && npx playwright install chromium`.

## Règle d’affectation et double aveugle

Une personne qui voit l’identité des auteurs d’une manifestation ne peut pas évaluer en aveugle : le président du comité, l’organisateur, le directeur du laboratoire organisateur (mêmes droits que l’organisateur) et l’administrateur ne sont jamais affectés comme évaluateurs, même s’ils sont membres du comité. L’affectation manuelle les affiche comme non éligibles avec ce motif.

Les tests backend utilisent la base définie par `TEST_DATABASE_URL` (par défaut `postgresql://r6:r6pass@localhost:5432/r6_test`).

## Arborescence

```
backend/    API Express : src/modules (une route par module fonctionnel), src/common (auth, PDF, stockage, e-mails),
            prisma/ (schéma, migrations, jeu de démonstration), test/
frontend/   Application Next.js d’origine : app/ (routes), components/, lib/ (store, client API, libellés)
dashboard/  Tableau de bord de pilotage (Next.js séparé, servi sous /dashboard)
e2e/        Scénario du jury dans le navigateur
docs/       Schéma de la base de données
PROGRESS.md Suivi des phases de développement
```

## Limites connues

- La passerelle de paiement, les dépôts BIB/ASJP et l’attribution des DOI sont **simulés** (aucun service externe contacté).
- Les e-mails partent vers MailHog en démonstration ; configurez `SMTP_*` pour un vrai serveur.
- Le cahier des charges officiel (PDF) n’a pas encore été fourni : la conformité a été établie à partir de la description du projet et du scénario du jury.
