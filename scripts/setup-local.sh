#!/usr/bin/env bash
# Installation locale SANS Docker (Linux) : Node.js 22, pnpm et PostgreSQL 16 installés sur la machine.
#   ./scripts/setup-local.sh           installe, crée la base si besoin, charge la démo si la base est vide
#   ./scripts/setup-local.sh --reset   recharge le jeu de démonstration (efface les données de la base r6)
# Variables : DATABASE_URL (sinon postgresql://r6:r6pass@localhost:5432/r6, créée via sudo -u postgres).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
RESET=false
[[ "${1:-}" == "--reset" ]] && RESET=true

say() { printf '\n\033[1;34m→ %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

say "Vérification des prérequis"
command -v node >/dev/null || die "Node.js 22 est requis (https://nodejs.org ou nvm install 22)."
[[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]] || die "Node.js 22 ou plus est requis (version actuelle : $(node -v))."
if ! command -v pnpm >/dev/null; then
  say "pnpm absent : activation via corepack"
  corepack enable pnpm 2>/dev/null || npm install -g pnpm || die "Installez pnpm : npm install -g pnpm"
fi
command -v psql >/dev/null || die "PostgreSQL 16 est requis (Ubuntu/Debian : sudo apt install postgresql)."

DB_URL="${DATABASE_URL:-postgresql://r6:r6pass@localhost:5432/r6}"
if [[ -z "${DATABASE_URL:-}" ]]; then
  say "Base PostgreSQL r6 (utilisateur r6) — sudo peut demander votre mot de passe"
  if ! PGPASSWORD=r6pass psql -h localhost -U r6 -d r6 -c 'select 1' >/dev/null 2>&1; then
    sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'r6') THEN CREATE ROLE r6 LOGIN PASSWORD 'r6pass' CREATEDB; END IF;
END $$;
SQL
    sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='r6'" | grep -q 1 || sudo -u postgres createdb -O r6 r6
    sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='r6_test'" | grep -q 1 || sudo -u postgres createdb -O r6 r6_test
  fi
  PGPASSWORD=r6pass psql -h localhost -U r6 -d r6 -c 'select 1' >/dev/null || die "Connexion impossible à $DB_URL (PostgreSQL est-il démarré ? sudo systemctl start postgresql)"
fi

say "Configuration de l'API (backend/.env)"
if [[ ! -f backend/.env ]]; then
  cp backend/.env.example backend/.env
  SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  sed -i "s#^JWT_SECRET=.*#JWT_SECRET=$SECRET#; s#^DATABASE_URL=.*#DATABASE_URL=$DB_URL#" backend/.env
  echo "backend/.env créé (secret JWT aléatoire)."
else
  echo "backend/.env existe déjà : conservé."
fi

say "Dépendances de l'API"
(cd backend && npm ci --no-audit --no-fund && npx prisma generate >/dev/null)

say "Migrations"
(cd backend && npx prisma migrate deploy)

USERS=$(cd backend && node --input-type=module -e "
import 'dotenv/config'; import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
const r = await c.query('select count(*)::int as n from \"User\"'); console.log(r.rows[0].n); await c.end();")
if $RESET || [[ "$USERS" == "0" ]]; then
  say "Jeu de démonstration"
  (cd backend && SEED_ALLOW_RESET=$RESET npm run db:seed)
  echo "Identifiants des comptes (un mot de passe aléatoire par compte) : backend/seed-accounts.local.json"
else
  echo "La base contient déjà $USERS comptes : jeu de démonstration non rechargé (--reset pour le recharger)."
fi

say "Dépendances du site et du tableau de bord"
(cd frontend && pnpm install --frozen-lockfile)
(cd dashboard && pnpm install --frozen-lockfile)

say "Terminé. Lancez : ./scripts/dev.sh"
