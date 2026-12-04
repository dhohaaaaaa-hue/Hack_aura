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

## Données de démonstration

- **CIIA** (conférence internationale, dans 75 jours) : appel à communications ouvert, 4 thèmes, comité de 6 membres dont 2 externes, 12 soumissions de 3 établissements, 30 inscriptions (8 présentateurs, 14 auditeurs, 8 étudiants ; 24 payées, 6 en attente).
- **Journée d’étude Cybersécurité** (aujourd’hui) : pour essayer le scan des badges avec le compte ATS. L’étudiant de démo y est inscrit et payé, mais pas encore pointé.
- **Séminaire Méthodes numériques** (il y a 20 jours) : 6 présents, attestations disponibles (l’organisatrice peut délivrer les 2 restantes).
- Dossiers en attente N2, en attente N3, refusé et brouillon pour le circuit de validation.
- Bonus : 20 places en résidence pour la CIIA (17 réservées), 3 communications acceptées dont 2 avec version finale (livre d’actes, BIB, ASJP et rapport final depuis la fiche de l’événement).

Paiement simulé : seules les cartes de test affichées sur la passerelle sont acceptées (`4242 4242 4242 4242` succès, `4000 0000 0000 0002` refus, `4000 0000 0000 0119` pas de réponse). Le scan par la caméra du navigateur demande HTTPS (ou `localhost`) ; sinon, l’appareil photo du téléphone ouvre directement le lien contenu dans le QR Code.

## Sécurité

- Session par cookie `httpOnly` / `SameSite=Lax` (jeton aléatoire, seul son hachage est en base), révocable ; mots de passe bcrypt.
- Le profil (A1…N4) est lu en base à chaque requête, jamais pris du navigateur. Matrice RBAC du CDC dans `api/src/lib/rbac.ts`.
- En-tête `X-R6-Client` obligatoire sur les requêtes qui modifient (CSRF), limitation des tentatives de connexion, Helmet.
- Validation Zod de toutes les entrées, erreurs au format `{ error: { code, message, details } }`.
- Journal horodaté (`ActivityLog`) de chaque action sensible.
- Manuscrits servis par URL signée et temporaire (5 min) ; copie anonymisée (métadonnées PDF supprimées) pour les évaluateurs.
- Paiement : webhook signé HMAC et idempotent, clé d’idempotence par essai, aucune donnée de carte conservée (4 derniers chiffres seulement).
- Participant sans compte : clé personnelle dans le lien reçu par e-mail, seule son empreinte est stockée.
- Reçus, badges et attestations portent un code et un QR Code vérifiables sur `/verification`.

## Tests

```bash
cd api && npm test      # base de test dédiée r6v2_test
cd web && npm run lint && npm run typecheck
```

Suivi des phases et des exigences : [`docs/PROGRESS.md`](docs/PROGRESS.md).
