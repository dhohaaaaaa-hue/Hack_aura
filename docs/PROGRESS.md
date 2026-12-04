# Suivi — reconstruction R6 (v2)

L’ancienne version (Next.js + Express, PR #1) reste dans l’historique Git et sur la branche `r6-platform`.

| Phase | Contenu | État |
|---|---|---|
| 1 | Fondations : schéma complet de la base, authentification, RBAC, journal, validation, erreurs, OpenAPI, mises en page, comptes de démo, installation sans Docker | Terminé |
| 2 | M1 création et validation N2/N3, comité scientifique | À faire |
| 3 | M2 page publique | À faire |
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
