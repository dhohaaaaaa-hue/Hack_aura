# Suivi du développement — Plateforme R6

Dernière mise à jour : 4 décembre 2026 (phase 13). Branche de travail : `tT`.

Règle de ce fichier : un résultat n’est noté « réussi » que si la commande a réellement été exécutée.

## Phases

| Phase | Contenu | État |
|---|---|---|
| 1 | Audit du frontend Next.js fourni, plan, choix de la pile backend | Terminé |
| 2 | Backend : Express 5, Prisma 7, PostgreSQL, authentification par session, RBAC, OpenAPI | Terminé |
| 3 | M1 manifestations et circuit de validation, M2 pages publiques | Terminé |
| 4 | M3 appel à communications, comité, double aveugle, affectation automatique, décisions | Terminé |
| 5 | M4 inscriptions et paiement simulé, M5 badges, présences, attestations, vérification ; M6 et M7 (bonus) | Terminé |
| 6 | Frontend branché sur l’API réelle (suppression des données fictives), comptes, profil, ESLint | Terminé |
| 7 | Scénario du jury dans le navigateur, Docker Compose + MailHog, README, documentation | Terminé (PR à relire) |
| 8 | Site public en français, anglais et arabe (RTL) : accueil, agenda, fiche, inscription, paiement, vérification | Terminé |
| 9 | Évolutions demandées le 4 décembre : comptes en base et connexion par matricule, laboratoire « Autre », tarif négocié, badge unique, attestation après la fin, suppression des notes | Terminé (PR à relire) |
| 11 | Audit complet contre le PDF (`docs/REQUIREMENTS.md`), URL signées et temporaires pour les manuscrits, cache de la page publique, installation sans Docker (`scripts/setup-local.sh`, `scripts/dev.sh`), jeu de démo à 30 inscrits CIIA, tests des critères d’acceptation restants | Terminé (PR à relire) |
| 10 | Tableau de bord de pilotage séparé (`dashboard/`, servi sous `/dashboard`), données partagées, périmètre et gestion selon le rôle | Terminé (PR à relire), confronté au PDF du cahier des charges |
| 11 | Second audit contre le PDF : tout relancé sans Docker, faille du double aveugle corrigée, 360 px et WCAG AA vérifiés et corrigés, tests M6/M7 | Terminé (voir ci-dessous) |
| 12 | Comptes par profil (12 + service des manifestations) et matricules, suppression des comptes de démonstration de l’interface, circuit Soumise → doyen → Rectorat → publiée, règle d’un mois, budget détaillé, fiche de proposition PDF, notifications liées aux manifestations, liste des inscrits avec présence cochée et attestations des seuls présents | Terminé (voir ci-dessous) |
| 13 | Avis officiel (PDF) du directeur de laboratoire avant la décision du doyen, « Accepter / Refuser la demande » pour le doyen, suppression des libellés N1–N4, grille d’évaluation retirée de l’espace du directeur de laboratoire | Terminé (voir ci-dessous) |

## Phase 13 — avis du directeur de laboratoire et décision du doyen (branche `tT`, 4 décembre 2026)

Circuit : **Organisateur** (soumission) → **Directeur du laboratoire porteur** (avis officiel PDF) → **Doyen** (accepter / refuser la demande) → **Rectorat** (validation finale) → **publication** (accueil et liste publique).

- Base : migrations `20261206090000_lab_opinion_status` (statut `PENDING_LAB_OPINION`) et `20261206090100_event_avis` (table `EventAvis` : manifestation, fichier stocké, auteur, sens de l’avis, commentaire, date ; clés étrangères). Aucune table existante modifiée ni supprimée. À appliquer sur Neon avec `npx prisma migrate deploy`.
- Soumission : si le laboratoire porteur a un directeur autre que l’auteur, le dossier passe « En attente de l’avis du directeur de laboratoire » et le directeur est notifié. Sinon (laboratoire « Autre », ou proposition déposée par le directeur lui-même, qui ne peut pas donner un avis sur son propre dossier), il va directement au doyen.
- `POST /api/events/:id/avis` (directeur du laboratoire porteur uniquement) : PDF obligatoire (type et signature `%PDF-` contrôlés, 10 Mo max.), sens de l’avis, motif obligatoire si réservé ou défavorable. Le fichier est conservé dans le stockage (`event-avis`), l’avis est enregistré avec son auteur et sa date, l’historique reçoit une entrée, le dossier passe au doyen (transition conditionnelle : un seul avis), le doyen est notifié. L’avis est un document distinct de la proposition et des pièces jointes.
- `GET /api/events/:id/avis/:avisId/file` : mêmes droits que la fiche de proposition (organisateur, directeur, doyen, Rectorat, service des manifestations, chef de département).
- Doyen : « Demandes à accepter » avec organisateur, département et faculté, dates, date de soumission, fiche PDF, pièces jointes, avis du laboratoire téléchargeable, statut ; boutons « Accepter la demande » et « Refuser la demande » (motif obligatoire, organisateur et directeur du laboratoire notifiés). La demande de corrections reste disponible sur la fiche.
- Rectorat : « Valider définitivement » / « Refuser la demande » ; un refus notifie aussi le doyen.
- Fiche de la manifestation : suivi en 5 étapes (l’étape laboratoire est marquée « sans objet » quand elle ne s’applique pas), section « Avis du directeur de laboratoire ».
- Libellés N1, N2, N3, N4 retirés de l’interface, du tableau de bord, des notifications, de la fiche PDF, des messages d’erreur, du jeu de données et de la documentation de l’API ; les profils sont nommés (chef de département, directeur de laboratoire, doyen, Rectorat). Les noms internes de la base (`PENDING_N2`, `DEAN_N2`…) sont conservés pour ne pas migrer les données existantes.
- Formulaire de proposition : un seul composant (`EventForm`) pour la création et la modification, mêmes règles côté serveur.
- Statistiques : tableaux de bord calculés à partir de la base (aucune valeur aléatoire) ; listes de validation filtrées par le serveur selon le rôle.
- Jeu de données : avis PDF du directeur du LRI pour la CIIA 2027, la JSI’26 et le Hackathon (réservé), et une proposition en attente d’avis (« Journée d’Étude sur l’IA de Confiance »).

| Vérification | Commande | Résultat |
|---|---|---|
| Tests backend | `cd backend && npm test` | 130/130 réussis (dont `test/avis-workflow.test.ts` : 9 tests, circuit complet avec avis, refus, droits d’accès) |
| Lint et typage backend | `npm run lint`, `npm run typecheck` | 0 erreur |
| Lint, typage et build frontend et tableau de bord | `pnpm lint`, `pnpm typecheck`, `pnpm build` | 0 erreur |
| Scénario du jury dans Chromium | `node e2e/jury-scenario.mjs http://localhost:3000` | 26/26 étapes (l’organisatrice soumet, le directeur dépose l’avis PDF, le doyen télécharge l’avis et accepte, le Rectorat valide, page publique) |
| 360 px et WCAG 2.1 AA | `node e2e/a11y-mobile.mjs http://localhost:3000` | 31 pages conformes |

## Phase 12 — comptes, matricules, circuit de validation et liste des inscrits (branche `tT`, 4 décembre 2026)

Base existante conservée : migrations additives uniquement (`20261205090000_events_office_role`, `20261205090100_matricules_budget_notifications`), appliquées sur la base de développement sans perte (un matricule a été attribué aux comptes qui n’en avaient pas). L’authentification existante (session httpOnly, rôles lus en base) est conservée ; Neon ne demande que `DATABASE_URL`.

| Exigence | Réalisation | Vérification |
|---|---|---|
| Plus de comptes de démonstration dans l’interface | Menu « Compte de démonstration » et connexion en un clic retirés ; titre « Connectez-vous à votre espace » ; session absente → page de connexion | Captures `screenshots-r6/01-connexion.png` |
| 12 profils, un compte chacun | + « Service des manifestations » (rôle `EVENTS_OFFICE`) ; mot de passe aléatoire par compte, liste dans `backend/seed-accounts.local.json` (hors dépôt) | `workflow-r6.test.ts` : 13 connexions, chacune ouvre son espace |
| Matricule unique, format étudiant | Étudiant : année + 8 chiffres ; autres : `ENS`/`ATS`/`EXT`/`ADM` + 8 chiffres aléatoires ; contraintes en base ; connexion du personnel aussi par matricule | Tests : unicité et format sur tous les comptes, contraintes `CHECK`, connexion par matricule |
| Règle d’un mois | Formulaire (message sous la date, bouton bloqué) et serveur (`422 SUBMISSION_TOO_LATE`) | Tests API ; e2e étape 1 (date à J+20 refusée) |
| Fiche de proposition PDF | `GET /events/:id/proposal.pdf`, « Télécharger PDF » et « Imprimer » ; le dossier est enregistré avant la génération | Tests (droits : organisateur, doyen, Rectorat, service ; refus évaluateur, auteur, étudiant) ; e2e (PDF téléchargé) ; rendu vérifié (2 pages A4) |
| Circuit et notifications | Soumission → doyen (décision) + Rectorat et service (information) ; doyen → Rectorat ; Rectorat → publiée + organisateur, doyen, service ; refus motivé → organisateur ; notification liée à la manifestation, page « Notifications » | Tests : destinataires, champs stockés, Rectorat et service sans décision à l’étape doyen (403), motif visible |
| Mes manifestations | Type, date de soumission, dates, statut, motif de refus, historique dépliable, PDF | Capture `05-mes-manifestations.png` |
| Liste des inscrits, présence, attestations | Matricule, e-mail, inscription, case de présence enregistrée en base, « Générer les attestations » (présents uniquement), retrait impossible après attestation | Test API (présent seul attesté, 409 après attestation) ; clic de la case dans Chromium |

| Vérification | Commande | Résultat |
|---|---|---|
| Tests backend | `cd backend && npm test` | 121/121 (dont 24 dans `test/workflow-r6.test.ts`) |
| Lint et typage | `npm run lint`, `npm run typecheck` (backend) ; `pnpm lint`, `pnpm typecheck`, `pnpm build` (frontend) | 0 erreur, build réussi |
| Scénario du jury dans Chromium | `node e2e/jury-scenario.mjs http://localhost:3000` | 25/25 étapes (règle d’un mois, budget détaillé et fiche PDF ajoutés) |
| 360 px et WCAG 2.1 AA | `node e2e/a11y-mobile.mjs` | 30 pages, 0 débordement, 0 violation axe-core, 0 erreur JS (dont notifications, liste des inscrits, espace du service des manifestations) |

Écart signalé : les 24 inscrits externes de la CIIA 2027 sont inscrits sans compte (le CDC autorise l’inscription sans compte) ; ils n’ont donc pas de matricule et la liste affiche « Sans compte ». Les inscrits ayant un compte (étudiants) affichent leur matricule.

## Phase 11 — second audit contre le PDF (branche `tT`, 4 décembre 2026)

Point de départ : `main` + commit d’audit `71811dc` (URL signées, cache public, installation sans Docker). La réécriture « v2 » de la branche `claude/project-thread-9i2hkm` (commit `efa9d36`, qui supprimait l’application existante) n’est **pas** reprise.

Tout a été relancé sur une installation sans Docker (`./scripts/setup-local.sh`, PostgreSQL 16 et Node 22 locaux) :

| Vérification | Commande | Résultat |
|---|---|---|
| Tests backend | `cd backend && npm test` | 97/97 (9 fichiers) |
| Lint et typage backend | `npm run lint`, `npm run typecheck` | 0 erreur |
| Lint, typage, build | `pnpm lint`, `pnpm typecheck`, `pnpm build` (`frontend/`, `dashboard/`) | 0 erreur, builds réussis |
| Scénario du jury dans Chromium | `node e2e/jury-scenario.mjs` | 24/24 étapes |
| 360 px et accessibilité | `node e2e/a11y-mobile.mjs` | 23/23 pages : 0 débordement, 0 violation axe-core WCAG 2.1 A/AA |
| Sonde double aveugle sur l’API démarrée | script ad hoc, puis `test/double-blind.test.ts` | aucune fuite après correction |

Défauts trouvés et corrigés :

- **Double aveugle (CO-03/CO-04)** : le directeur du laboratoire organisateur (N4, mêmes droits que l’organisateur, donc accès aux auteurs) était membre évaluateur de la CIIA 2027 et recevait 5 affectations. L’algorithme exclut désormais toute personne qui voit les auteurs (président, organisateur, N4 du laboratoire, administrateur). Affectations CIIA : 6/6/6/6, sans avertissement.
- **Contraste (WCAG 1.4.3)** : onglets inactifs de la page publique à 4,19:1 ; passés à la couleur `muted-foreground` (≥ 4,5:1).
- **360 px** : débordement de 34 px sur `/connexion`, de 153 px sur le tableau de bord de l’organisateur (graphique dans une grille), de 17 px sur le formulaire de proposition (boutons).
- **Noms accessibles (WCAG 2.5.3)** : boutons « Notifications » et « Menu du profil » ; tableaux défilants inaccessibles au clavier.

Nouveaux tests : `backend/test/double-blind.test.ts` (tout le jeu de démonstration), `backend/test/bonus.test.ts` (M6 : quota sous requêtes simultanées ; M7 : actes, BIB, ASJP, rapport final), cas « voit les auteurs » dans `unit.test.ts`, `e2e/a11y-mobile.mjs`.

Reste ouvert : EV-05 (bonus, salles R13 simulées) non commencé ; EV-06 (bonus) programme saisi à la main ; pas de test de charge ; pas d’intégration continue.

## Vérifications exécutées (4 décembre 2026)

| Vérification | Commande | Résultat |
|---|---|---|
| Tests backend (dont scénario du jury via l’API) | `cd backend && npm test` | 44/44 réussis (4 fichiers) |
| Lint backend | `cd backend && npm run lint` | 0 erreur |
| Typage backend | `cd backend && npm run typecheck` | 0 erreur |
| Lint frontend | `cd frontend && pnpm lint` | 0 erreur, 0 avertissement |
| Typage frontend | `cd frontend && pnpm typecheck` | 0 erreur |
| Build frontend | `cd frontend && pnpm build` | Réussi |
| Scénario du jury dans Chromium, serveurs locaux | `node e2e/jury-scenario.mjs` | 24/24 étapes (22 officielles + avis N1 + préparation du comité) |
| Images Docker | `docker build` backend et frontend | Réussi |
| Pile Docker Compose (Postgres, API, frontend, MailHog) | `docker compose up` | 4 services démarrés, API saine, données de démonstration chargées |
| Scénario du jury dans Chromium, pile Docker | `node e2e/jury-scenario.mjs http://localhost:3000` | 24/24 étapes ; 31 e-mails reçus dans MailHog |
| Scénario du jury après la phase 8 | `node e2e/jury-scenario.mjs http://localhost:3000` | 24/24 étapes |
| Captures FR / EN / AR (bureau et mobile, 5 pages publiques) | Playwright | Aucune erreur JavaScript, aucun débordement horizontal ; mise en page RTL vérifiée |
| Captures avant/après du frontend | Playwright, 37 pages, 10 profils, bureau et mobile | Aucune erreur JavaScript ; design d’origine conservé |

## Phase 11 — vérifications exécutées (4 décembre 2026)

| Vérification | Commande | Résultat |
|---|---|---|
| Installation sans Docker sur une base vide | `./scripts/setup-local.sh` puis `--reset` | Réussi (base créée, migrations, démo, dépendances) |
| Tests backend | `cd backend && npm test` | 89/89 réussis (dont `test/requirements.test.ts` : refus N2 motivé, URL signée, webhook rejoué, date limite, cache public) |
| Lint et typage backend | `npm run lint`, `npx tsc --noEmit` | 0 erreur |
| Lint et typage frontend | `pnpm lint`, `pnpm typecheck` | 0 erreur |
| Scénario du jury dans Chromium (serveurs lancés par `./scripts/dev.sh`) | `node e2e/jury-scenario.mjs http://localhost:3000` | 24/24 étapes |
| URL signée à travers le site (port 3000) | curl : connexion évaluateur, `file-url`, téléchargement, lien altéré | PDF anonymisé `…-anonyme-v1.pdf`, `no-store` ; lien altéré : 404 |

## Phase 10 — vérifications exécutées (4 décembre 2026)

| Vérification | Commande | Résultat |
|---|---|---|
| Tests backend | `cd backend && npm test` | 82/82 réussis (dont `test/dashboard.test.ts` : 17 tests d’accès, de périmètre, de gestion, d’export, du comité CO-06 et du rapport final) |
| Lint et typage backend | `npm run lint`, `npx tsc --noEmit` | 0 erreur |
| Lint, typage et build | `pnpm lint`, `pnpm typecheck`, `pnpm build` dans `frontend/` et `dashboard/` | 0 erreur, builds réussis |
| Scénario du jury dans Chromium | `node e2e/jury-scenario.mjs` | 24/24 étapes |
| Tableau de bord dans le navigateur | Script Playwright : Rectorat, doyen, chef de département, ATS, étudiant, organisatrice sur mobile | 22/22 contrôles (connexion unique et retour, périmètres, export CSV, rapport final PDF, objectifs enregistrés par le Rectorat, consultation seule pour le doyen et le N1, page Comité du président sans nom d’évaluateur, accès refusé à l’étudiant, pas de débordement mobile, aucune erreur console) |

Confrontation au cahier des charges (PDF reçu le 4 décembre) :

- Matrice RBAC (§ 3) : le N1 est ◎ sur les deux modules ; il voit donc désormais les budgets et recettes de son département, en lecture seule (ils étaient masqués). L’ATS (◎ événements, ✓ inscriptions) garde les inscrits et présences, sans budget. A1 n’a aucun accès aux événements : refusé.
- CO-06 (MVP) « Tableau de bord du président : avancement des évaluations, notes, décision ; relance des évaluateurs en retard » : nouvelle page Comité scientifique et relance manuelle (en plus des rappels automatiques J-3).
- PO-04 / W4 « rapport final envoyé à N2 et N3 » : lien vers le rapport final PDF pour le Rectorat, le doyen, l’organisateur et le N4.
- Le CDC ne parle pas d’objectifs annuels : ajout conservé, géré par le Rectorat et l’administrateur seulement.

## Données réelles de l’UBMA (4 décembre 2026)

Quatre manifestations réelles de 2026, relevées sur les sites de l’université et de ses facultés, sont ajoutées au jeu de démonstration avec leur source dans la description : IACDD 2026 (Faculté de Technologie, 27–28 avril), Annaba Innovation Days 3e édition (18–19 mai), Hackathon « Technologie et développement durable » (23–25 juin) et le forum national sur les énergies renouvelables et la sécurité énergétique (Faculté SECG, 26 septembre). Aucune inscription, aucun paiement ni aucune validation n’est inventé pour elles. CCA’2026 n’est pas retenue : elle est organisée par l’École nationale supérieure de cybersécurité (Alger), pas par l’UBMA. Les manifestations fictives restent nécessaires au scénario du jury (appel à communications ouvert, circuit de validation, présences).

## Phase 9 — vérifications exécutées (4 décembre 2026)

| Vérification | Commande | Résultat |
|---|---|---|
| Tests backend | `cd backend && npm test` | 65/65 réussis (5 fichiers, dont `test/changes.test.ts` : 21 tests pour les évolutions) |
| Lint et typage backend | `npm run lint`, `npm run typecheck` | 0 erreur |
| Lint, typage et build frontend | `pnpm lint`, `pnpm typecheck`, `pnpm build` | 0 erreur, build réussi |
| Scénario du jury dans Chromium | `node e2e/jury-scenario.mjs http://localhost:3000` | 24/24 étapes (tarif négocié à l’étape 13, attestation verrouillée puis disponible à l’étape 21) |
| Contrôle de chaque évolution dans l’interface | Script Playwright (connexion, badges, « Autre », négociation, attestations, mobile) | Tous les contrôles réussis, aucune erreur JavaScript |

Cause du badge « en double » : l’écran « Mon badge » (et la page d’inscription) utilisaient la liste des inscriptions **gérées** pour un compte du personnel, si bien qu’une organisatrice voyait les badges de tous ses participants, et pouvait retrouver le badge d’une autre personne en s’inscrivant. Ces écrans utilisent désormais uniquement les inscriptions de la personne connectée. Côté serveur, la création des documents passe par `INSERT … ON CONFLICT DO NOTHING` sur l’index unique `(kind, registrationId)` : un nouvel essai de paiement ou un double clic ne crée ni second badge ni erreur.

Notes supprimées (interface et PDF) :

- Connexion : encadré « comptes de démonstration / rôles attribués par le serveur ». Mot de passe oublié : mention de MailHog.
- Inscription : phrase « aucun compte n’est nécessaire… », ligne « Profil connecté », consigne « présentez votre badge » dans la confirmation (FR, EN, AR).
- Paiement : paragraphe « passerelle simulée… » (la liste cliquable des cartes de test reste, sous le titre « Cartes de test »).
- Proposition de manifestation : aide du budget, note « 0 DA = inscription gratuite », encadré du récapitulatif sur le circuit N2/N3, aide des pièces jointes réduite aux formats.
- Soumission : encadré sur la suppression des métadonnées PDF et la phrase sur le nombre d’évaluateurs.
- Comité : aide sous le champ e-mail. Contrôle des présences : encadré « Info ». Archives : encadré « API simulées ». Mes attestations : sous-titre de page. Accès réservé : mention des comptes de démonstration.
- Reçu (écran) : phrase « document de démonstration sans valeur comptable » remplacée par « Paiement simulé : aucune transaction bancaire réelle. »
- PDF : reçu (phrase de démonstration raccourcie comme ci-dessus), badge (« Présentez ce QR code à l’accueil »), pied de vérification (« Scannez le QR code ou saisissez le code »).

Conservé volontairement : libellés, messages d’erreur, consignes de format (« Un objectif par ligne », « Appuyez sur Entrée », taille maximale des fichiers), règle d’anonymisation des manuscrits, mention « Non transmis aux auteurs » sur le commentaire confidentiel, mention de paiement simulé sur le reçu (un reçu sans cette mention pourrait passer pour une preuve de paiement réelle).

## Corrections issues des vérifications

- La page publique d’une manifestation débordait de 24 px sur mobile (barre d’onglets) ; l’en-tête mobile tronquait le nom de la plateforme.
- Une manifestation sans date limite de soumission provoquait une erreur « Invalid time value » sur l’agenda.
- Une manifestation terminée proposait encore « S’inscrire » (le serveur refusait déjà l’inscription).
- Un participant sans compte qui rechargeait la page d’inscription repartait de zéro ; l’inscription de ce navigateur est désormais reprise, avec le téléchargement de l’attestation.
- Le directeur de laboratoire n’avait pas d’accès à « Nouvelle proposition » alors que le scénario commence par lui.
- La limite de connexions comptait aussi les connexions réussies (blocage d’une démonstration qui change souvent de compte) : seuls les échecs comptent désormais, et les demandes de réinitialisation ont leur propre limite.
- Le motif de refus de la carte de test `…0002` était tiré au hasard ; il est désormais fixe (démonstration reproductible).
- Les chiffres « réalisées » des catégories de l’accueil étaient fictifs ; ils viennent maintenant de l’API.
- Le jeu de démonstration supprimait le dossier de stockage lui-même, ce qui échouait sur un volume Docker.

## Points ouverts

- Les espaces connectés (`/espace`), la connexion et le compte restent en français, comme le contenu saisi par les organisateurs (titre anglais affiché quand il existe).
- Les étudiants sans e-mail enregistré ne peuvent pas utiliser « Mot de passe oublié » (réinitialisation par e-mail) ; leur compte est géré par l’université.
- La création de compte en ligne est réservée aux comptes externes ; les comptes étudiants et du personnel viennent de la base de l’université.
- Les e-mails envoyés après la confirmation d’une inscription sans compte renvoient vers la page d’inscription sans jeton ; ils fonctionnent depuis le navigateur utilisé pour l’inscription, ou via le lien du premier e-mail.
