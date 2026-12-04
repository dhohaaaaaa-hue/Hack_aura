# R6 — Manifestations scientifiques (UBMA)

Plateforme de gestion des manifestations scientifiques de l’Université Badji Mokhtar – Annaba : proposition et validation des événements (avis N1/N4, décanat N2, rectorat N3), page publique, appel à communications avec évaluation en double aveugle, inscriptions avec paiement simulé, badges QR, contrôle des présences, attestations vérifiables, hébergement (M6) et actes/archivage (M7).

| Application | Technologies | Port |
|---|---|---|
| `frontend/` | Next.js 16, React 19, TypeScript, Tailwind 4, shadcn/ui, Lucide, Recharts | 3000 |
| `backend/` | Node 22, Express 5, Prisma 7, PostgreSQL 16, Zod 4, OpenAPI/Swagger | 4000 |
| MailHog | Boîte de réception de test (tous les e-mails de la plateforme) | 8025 |

Le frontend appelle l’API sur le même domaine (`/api/*`, réécrit par Next vers le backend) : aucun secret ni identifiant de base n’est présent côté navigateur.

## Démarrage rapide (Docker)

```bash
cp .env.example .env    # puis remplacez POSTGRES_PASSWORD et JWT_SECRET
docker compose up --build
```

- Plateforme : http://localhost:3000
- API et documentation Swagger : http://localhost:4000/api/docs
- E-mails envoyés (MailHog) : http://localhost:8025

Au premier démarrage, l’API applique les migrations puis charge le jeu de démonstration **si la base est vide** (les redémarrages suivants conservent les données). `SEED_DEMO_DATA=false` désactive ce chargement.

## Développement local

Prérequis : Node.js 22, pnpm, PostgreSQL 16.

```bash
# API
cd backend
cp .env.example .env              # adaptez DATABASE_URL et JWT_SECRET
npm ci
npx prisma migrate deploy
npm run db:seed                   # jeu de démonstration (vide puis recharge la base)
npm run dev                       # http://localhost:4000

# Frontend (autre terminal)
cd frontend
pnpm install
pnpm dev                          # http://localhost:3000 (BACKEND_URL=http://localhost:4000 par défaut)
```

## Comptes de démonstration

Mot de passe commun : **`demo1234`**. Les comptes sont aussi proposés en un clic sur la page de connexion.

| Profil | E-mail |
|---|---|
| Organisateur | `a.bouzid@univ-annaba.dz` |
| Directeur de laboratoire (N4, peut proposer) | `n.farah@univ-annaba.dz` |
| Chef de département (N1, avis) | `chef.info@univ-annaba.dz` |
| Doyen (N2) | `doyen.fsi@univ-annaba.dz` |
| Rectorat (N3) | `vrpg@univ-annaba.dz` |
| Président(e) du comité scientifique | `k.benmerzoug@univ-annaba.dz` |
| Évaluateur interne | `r.hamdi@univ-annaba.dz` |
| Évaluatrice externe (Lyon) | `s.laurent@univ-lyon.fr` |
| Évaluateur externe (Sfax) | `a.chaouch@usf.tn` |
| Auteur externe (Guelma) | `w.mansouri@univ-guelma.dz` |
| Participant | `y.merabet@univ-annaba.dz` |
| Agent ATS (accueil, scan des badges) | `n.belaid@univ-annaba.dz` |
| Administrateur | `admin@univ-annaba.dz` |

Un même compte peut cumuler plusieurs espaces (par exemple organisateur et président du comité) : le menu du profil propose « Changer d’espace ». Les rôles sont **toujours** déterminés par le serveur.

Cartes de test de la passerelle simulée : `4242 4242 4242 4242` (accepté), `4000 0000 0000 0002` (refusé, fonds insuffisants), `4000 0000 0000 0119` (sans réponse puis échec).

## Scénario du jury (22 étapes)

Le scénario officiel est automatisé deux fois :

1. **Via l’API** (`backend/test/scenario.test.ts`), dans la suite de tests : `cd backend && npm test`.
2. **Dans un vrai navigateur, à travers l’interface** (`e2e/jury-scenario.mjs`, Playwright) :

   ```bash
   cd backend && npm ci && cd ../e2e    # le script génère son PDF de test avec pdfkit (backend)
   npm install && npx playwright install chromium
   node jury-scenario.mjs http://localhost:3000     # API et frontend démarrés, base de démonstration chargée
   ```

   Chaque étape produit une capture dans `e2e/out/` et le bilan dans `e2e/out/results.json`. Le script crée ses propres données (titres suffixés) : il peut être rejoué sans réinitialiser la base.

| # | Étape | Écran |
|---|---|---|
| 1–2 | Le directeur de laboratoire crée une journée d’étude et la soumet | Espace › Nouvelle proposition |
| (bonus) | Le chef de département émet un avis consultatif N1 | Espace › Avis à émettre |
| 3 | Le doyen valide (N2) | Espace › Demandes à valider |
| 4 | Le rectorat valide (N3), fixe le budget alloué et le code budgétaire | Espace › Demandes à valider |
| 5 | La page publique est accessible sans compte | `/manifestations/<slug>` |
| (préparation) | Comité de 5 membres dont 2 externes, publication de l’appel | Fiche de la manifestation |
| 6 | Un auteur externe soumet un PDF (numéro unique + accusé de réception) | Espace › Nouvelle soumission |
| 7–8 | Deux évaluateurs éligibles sont affectés automatiquement (aucun de l’établissement des auteurs) | Espace › Comité scientifique |
| 9 | Les évaluateurs ne voient ni les auteurs ni leurs établissements (PDF anonymisé) | Espace › Articles assignés |
| 10 | Les évaluateurs notent la grille pondérée | Formulaire d’évaluation |
| 11 | Le président accepte la communication | Espace › Comité scientifique |
| 12 | L’auteur télécharge le rapport anonymisé (Évaluateur A/B) | Espace › Mes soumissions |
| 13 | Un participant s’inscrit sans compte | `/manifestations/<slug>/inscription` |
| 14 | Premier paiement refusé, l’inscription est conservée | Étape Paiement |
| 15–16 | Second paiement accepté, sans double débit (double clic compris) | Étape Paiement |
| 17–18 | Reçu PDF et badge QR téléchargés | Étape Confirmation |
| 19–20 | L’agent ATS enregistre la présence, un second passage est détecté | Espace › Contrôle des présences |
| 21 | Émission des attestations, téléchargement par le participant | Fiche de la manifestation / Confirmation |
| 22 | Vérification publique de l’attestation, sans données privées | `/verification?code=…` |

## Modules

| Module | Contenu |
|---|---|
| M1 Manifestations et validation | Dossier en 4 étapes, pièces justificatives, circuit N2 → N3 avec historique horodaté, demandes de corrections, refus motivé, avis consultatifs N1/N4, budget alloué et code budgétaire |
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
- Fichiers stockés hors du dossier public, servis après contrôle d’accès ; PDF vérifiés (signature `%PDF-`) et anonymisés pour les évaluateurs.
- Paiement : aucun numéro de carte stocké (seuls les 4 derniers chiffres simulés), clé d’idempotence contre les doubles débits.
- Accès sans compte par jeton aléatoire, dont seul le hachage est conservé.
- Vérification publique des documents : titulaire masqué (« Lina H. »), aucune adresse ni établissement exposés.
- Journal d’audit des actions sensibles ; en-têtes de sécurité via Helmet.

## Qualité

| Commande | Dossier | Contenu |
|---|---|---|
| `npm test` | `backend/` | 44 tests (Vitest + Supertest) dont le scénario du jury, sur une base `r6_test` dédiée |
| `npm run lint` / `npm run typecheck` | `backend/` | ESLint (typescript-eslint) et TypeScript strict |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | `frontend/` | ESLint (config Next), TypeScript, build de production |
| `node e2e/jury-scenario.mjs` | racine | Scénario du jury dans Chromium |

Les tests backend utilisent la base définie par `TEST_DATABASE_URL` (par défaut `postgresql://r6:r6pass@localhost:5432/r6_test`).

## Arborescence

```
backend/    API Express : src/modules (une route par module fonctionnel), src/common (auth, PDF, stockage, e-mails),
            prisma/ (schéma, migrations, jeu de démonstration), test/
frontend/   Application Next.js d’origine : app/ (routes), components/, lib/ (store, client API, libellés)
e2e/        Scénario du jury dans le navigateur
docs/       Schéma de la base de données
PROGRESS.md Suivi des phases de développement
```

## Limites connues

- La passerelle de paiement, les dépôts BIB/ASJP et l’attribution des DOI sont **simulés** (aucun service externe contacté).
- Les e-mails partent vers MailHog en démonstration ; configurez `SMTP_*` pour un vrai serveur.
- Le cahier des charges officiel (PDF) n’a pas encore été fourni : la conformité a été établie à partir de la description du projet et du scénario du jury.
