# Déploiement Supabase + Vercel

La base de données est sur **Supabase** (PostgreSQL). L’application est déployée en **3 projets Vercel** créés à partir du même dépôt GitHub : l’API (`backend`), le site (`frontend`) et le tableau de bord (`dashboard`). Le site relaie `/api` et `/dashboard` vers les deux autres : une seule adresse, une seule connexion.

Les fichiers (pièces jointes, avis PDF, manuscrits, badges, attestations) sont stockés **dans la base** (table `FileBlob`) : aucun service de stockage à configurer. Taille maximale d’un fichier sur Vercel : 4 Mo.

> La clé **anon** de Supabase n’est pas utilisée : l’application parle à PostgreSQL côté serveur avec `DATABASE_URL`. La clé anon est publique ; le schéma active la sécurité au niveau des lignes sur toutes les tables pour que l’API REST de Supabase ne donne accès à rien avec cette clé.

## 1. Créer la base (Supabase)

1. https://supabase.com → **New project** (notez le mot de passe de la base).
2. **SQL Editor → New query**, collez tout le contenu de [`schema.sql`](schema.sql), **Run**.
3. **Connect** (en haut) → **ORMs** ou **Connection string** → mode **Transaction pooler** (port 6543). Copiez l’URL et remplacez `[YOUR-PASSWORD]` par le mot de passe de la base. C’est votre `DATABASE_URL`.

## 2. Créer les comptes (une fois, depuis un ordinateur ou un Codespace)

La base est vide : sans comptes, personne ne peut se connecter. Le jeu de données de démonstration (comptes par profil, manifestations, inscriptions) se charge ainsi :

```bash
cd backend && npm ci
DATABASE_URL="postgresql://…pooler.supabase.com:6543/postgres" SEED_PASSWORD="ChoisissezUnMotDePasse1" npm run db:seed
```

Tous les comptes reçoivent le mot de passe `SEED_PASSWORD` (par ex. `doyen.fsi@univ-annaba.dz`). Sans `SEED_PASSWORD`, un mot de passe par compte est écrit dans `backend/seed-accounts.local.json`.

## 3. Déployer sur Vercel (3 projets)

Pour chaque projet : https://vercel.com → **Add New → Project** → dépôt `Hack_aura` → **Root Directory** indiqué ci-dessous → **Environment Variables** → **Deploy**.

| Projet | Root Directory | Variables |
|---|---|---|
| API | `backend` | `DATABASE_URL` (Supabase), `JWT_SECRET` (64 caractères aléatoires), `PUBLIC_URL` (adresse du site, ex. `https://r6-site.vercel.app`), `CRON_SECRET` (facultatif, tâches quotidiennes) |
| Tableau de bord | `dashboard` | `BACKEND_URL` (adresse du projet API) |
| Site | `frontend` | `BACKEND_URL` (adresse du projet API), `DASHBOARD_URL` (adresse du projet tableau de bord) |

Ordre conseillé : API, puis tableau de bord, puis site. Si vous créez le site avant de connaître son adresse, renseignez ensuite `PUBLIC_URL` dans le projet API et redéployez-le (**Deployments → ⋯ → Redeploy**).

Le site s’ouvre à l’adresse du projet **frontend** ; le tableau de bord à `/dashboard` de cette même adresse.

## Mises à jour du schéma

`schema.sql` enregistre l’historique des migrations Prisma. Quand une nouvelle migration est ajoutée au dépôt :

```bash
cd backend && DATABASE_URL="postgresql://…supabase.com:5432/postgres" npx prisma migrate deploy
```

(utilisez l’URL **Session pooler** ou **Direct**, port 5432, pour les migrations). Régénérer le fichier : `cd backend && node scripts/export-supabase-sql.mjs`.

## Limites sur Vercel (plan gratuit)

- Fichiers de 4 Mo au plus (limite des requêtes Vercel).
- Tâches planifiées une fois par jour (rappels aux évaluateurs, attestations après la clôture, paiements expirés) si `CRON_SECRET` est défini.
- Les e-mails ne partent que si un serveur SMTP est configuré (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) ; les notifications restent visibles dans l’application.
