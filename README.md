# R6 — Manifestations scientifiques

Module R6 du PUI (cahier des charges v6) : proposition et validation des événements (N2 puis N3), page publique, appel à communications avec évaluation en double aveugle, inscriptions avec paiement simulé, badges QR et attestations vérifiables.

| Dossier | Rôle | Technologies | Port |
|---|---|---|---|
| `api/` | API REST documentée (OpenAPI) | Node.js 22, Express 5, Prisma 7, PostgreSQL 16, Zod | 4000 |
| `web/` | Site public + espaces privés | Next.js 16, React 19, TypeScript, Tailwind CSS 4 | 3000 |

## Installation sans Docker (Linux)

Prérequis : Node.js 22 et PostgreSQL 16 (`sudo apt install postgresql`).

```bash
./scripts/setup.sh      # une fois : base r6v2, dépendances, migrations, jeu de démonstration
./scripts/dev.sh        # lance l'API et le site (Ctrl+C pour arrêter)
```

- Site : http://localhost:3000 — espace privé : http://localhost:3000/espace
- Documentation de l'API (Swagger) : http://localhost:4000/api/docs
- `./scripts/setup.sh --reset` recharge le jeu de démonstration.

## Comptes de démonstration

Mot de passe commun : **`demo1234`** (liste cliquable sur la page de connexion).

| Profil | E-mail |
|---|---|
| Organisatrice, enseignante (A2) | `a.bouzid@univ-annaba.dz` |
| Directeur de laboratoire (N4) | `n.farah@univ-annaba.dz` |
| Département (N1) | `chef.info@univ-annaba.dz` |
| Doyen, faculté (N2) | `doyen.fsi@univ-annaba.dz` |
| Rectorat (N3) | `rectorat@univ-annaba.dz` |
| Présidente du comité scientifique | `k.benmerzoug@univ-annaba.dz` |
| Évaluateur interne | `r.hamdi@univ-annaba.dz` |
| Évaluatrice externe (Lyon) | `s.laurent@univ-lyon1.fr` |
| Évaluateur externe (Sfax) | `a.chaouch@usf.tn` |
| Auteur externe (Guelma) | `w.mansouri@univ-guelma.dz` |
| Personnel ATS (A3) | `ats@univ-annaba.dz` |
| Étudiant (A1) | `etudiant@univ-annaba.dz` |
| Administrateur | `admin@univ-annaba.dz` |

## Sécurité

- Session par cookie `httpOnly` / `SameSite=Lax` (jeton aléatoire, seul son hachage est en base), révocable ; mots de passe bcrypt.
- Le profil (A1…N4) est lu en base à chaque requête, jamais pris du navigateur. Matrice RBAC du CDC dans `api/src/lib/rbac.ts`.
- En-tête `X-R6-Client` obligatoire sur les requêtes qui modifient (CSRF), limitation des tentatives de connexion, Helmet.
- Validation Zod de toutes les entrées, erreurs au format `{ error: { code, message, details } }`.
- Journal horodaté (`ActivityLog`) de chaque action sensible.

## Tests

```bash
cd api && npm test      # base de test dédiée r6v2_test
cd web && npm run lint && npm run typecheck
```

Suivi des phases et des exigences : [`docs/PROGRESS.md`](docs/PROGRESS.md).
