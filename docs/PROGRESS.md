# Suivi — reconstruction R6 (v2)

L’ancienne version (Next.js + Express, PR #1) reste dans l’historique Git et sur la branche `r6-platform`.

| Phase | Contenu | État |
|---|---|---|
| 1 | Fondations : schéma complet de la base, authentification, RBAC, journal, validation, erreurs, OpenAPI, mises en page, comptes de démo, installation sans Docker | Terminé |
| 2 | M1 création et validation N2/N3, comité scientifique | Terminé |
| 3 | M2 page publique | Terminé |
| 4 | M3 appel à communications et évaluation en double aveugle | À faire |
| 5 | M4 inscriptions et paiement simulé | À faire |
| 6 | M5 badges QR et attestations | À faire |
| 7 | Bonus | À faire |

## Phase 1 — vérifications

| Vérification | Résultat |
|---|---|
| `cd api && npm test` | 12/12 (connexion, validation, cookie httpOnly, CSRF, 401, déconnexion, compte externe, matrice RBAC, comptes de démo, journal, OpenAPI) |
| `cd web && npm run lint && npm run typecheck` | 0 erreur |
| `./scripts/setup.sh` | Réussi |
| Connexion du doyen dans Chromium (1280 px et 360 px) | Réussi, pas de débordement horizontal, aucune erreur JavaScript |

## Phase 2 — M1 : vérifications

| Exigence | Preuve |
|---|---|
| EV-01 formulaire validé en temps réel, brouillon | `api/test/m1-events.test.ts` (erreurs par champ, brouillon A2) ; Chromium : message affiché à la saisie, brouillon enregistré |
| Seuls A2 et N4 proposent | test : A1, A3, N2, externe → 403 |
| EV-02 N2 puis N3, avis motivé, budget alloué, code budgétaire généré | test complet du circuit (refus N2 motivé → correction → avis favorable → budget N3, code `R6-AAAA-FAC-XXXX`) ; Chromium : doyen puis rectorat (écran 360 px) |
| Un refus renvoie le dossier avec le motif | test : statut « refusé », motif visible, modification et nouvelle soumission possibles, organisateur notifié |
| Timeline horodatée + journal | test : 3 décisions horodatées avec leur auteur, actions dans `ActivityLog` |
| EV-03 comité interne/externe, président/évaluateur, invitation | test : un seul président, invitation d’une personne inconnue, activation du compte, rôle « évaluateur » par événement ; Chromium : l’invité active son accès et voit l’événement |
| N1 lecture seule de son département | test |

`cd api && npm test` : 24/24.

## Phase 3 — M2 : vérifications

| Exigence | Preuve |
|---|---|
| EV-04 page générée à partir des données : présentation, thèmes, dates clés, comité, programme, liens d’inscription et de soumission | `api/test/m2-public.test.ts` ; page `/evenements/{slug}` rendue côté serveur |
| Publiée seulement après N3, sans connexion | test : 404 en brouillon, en attente N2, en attente N3 ; 200 après N3 ; absente de la liste avant ; Chromium : 404 sur un dossier en attente |
| Aucune donnée interne exposée | test : ni budget, ni avis, ni e-mails, ni ressources |
| Responsive dès 360 px | Chromium : accueil et page de la conférence à 360 px, pas de débordement horizontal |
| Français, anglais (conseillé), arabe RTL (bonus) | `?lang=en` (titre et présentation en anglais quand ils existent), `?lang=ar` (libellés en arabe, mise en page de droite à gauche) |
| Performance (cache) | réponses anonymes de l’API en cache 15 s, jamais pour un utilisateur connecté (test) |
