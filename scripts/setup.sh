#!/usr/bin/env bash
# Installation locale SANS Docker (Linux) — prérequis : Node.js 22 et PostgreSQL 16.
#   ./scripts/setup.sh          installe, crée la base si besoin, charge la démo si la base est vide
#   ./scripts/setup.sh --reset  recharge le jeu de démonstration (efface les données)
# Base existante : DATABASE_URL=postgresql://… ./scripts/setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
RESET=false; [[ "${1:-}" == "--reset" ]] && RESET=true
say() { printf '\n\033[1;34m→ %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

say "Prérequis"
command -v node >/dev/null || die "Node.js 22 est requis."
[[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]] || die "Node.js 22 ou plus est requis (actuel : $(node -v))."
command -v psql >/dev/null || die "PostgreSQL 16 est requis (Ubuntu/Debian : sudo apt install postgresql)."

DB_URL="${DATABASE_URL:-postgresql://r6:r6pass@localhost:5432/r6v2}"
if [[ -z "${DATABASE_URL:-}" ]] && ! PGPASSWORD=r6pass psql -h localhost -U r6 -d r6v2 -c 'select 1' >/dev/null 2>&1; then
  say "Création de l'utilisateur r6 et des bases r6v2 / r6v2_test (sudo peut demander votre mot de passe)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -qc "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='r6') THEN CREATE ROLE r6 LOGIN PASSWORD 'r6pass' CREATEDB; END IF; END \$\$;"
  for db in r6v2 r6v2_test; do
    sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 || sudo -u postgres createdb -O r6 "$db"
  done
  PGPASSWORD=r6pass psql -h localhost -U r6 -d r6v2 -c 'select 1' >/dev/null || die "PostgreSQL ne répond pas (sudo systemctl start postgresql)."
fi

say "API : configuration et dépendances"
if [[ ! -f api/.env ]]; then
  cp api/.env.example api/.env
  SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  sed -i "s#^APP_SECRET=.*#APP_SECRET=$SECRET#; s#^DATABASE_URL=.*#DATABASE_URL=$DB_URL#" api/.env
fi
(cd api && npm ci --no-audit --no-fund && npx prisma generate >/dev/null && npx prisma migrate deploy)

USERS=$(cd api && node --input-type=module -e "
import 'dotenv/config'; import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
console.log((await c.query('select count(*)::int n from \"User\"')).rows[0].n); await c.end();")
if $RESET || [[ "$USERS" == "0" ]]; then say "Jeu de démonstration"; (cd api && npm run db:seed); else echo "Base déjà remplie ($USERS comptes) : démo conservée (--reset pour recharger)."; fi

say "Site web : dépendances"
(cd web && npm ci --no-audit --no-fund)
say "Terminé. Lancez : ./scripts/dev.sh"
