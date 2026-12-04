# Suivi du développement — Plateforme R6

Dernière mise à jour : 4 décembre 2026. Branche de travail : `r6-platform`.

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

- Le cahier des charges officiel (PDF) n’a pas encore été transmis : à relire dès réception pour confirmer la conformité.
- Les espaces connectés (`/espace`), la connexion et le compte restent en français, comme le contenu saisi par les organisateurs (titre anglais affiché quand il existe).
- Les e-mails envoyés après la confirmation d’une inscription sans compte renvoient vers la page d’inscription sans jeton ; ils fonctionnent depuis le navigateur utilisé pour l’inscription, ou via le lien du premier e-mail.
