#!/usr/bin/env bash
# Lance l'API (4000), le tableau de bord (3001) et le site (3000) en mode développement, sans Docker.
# Ctrl+C arrête les trois. Préalable : ./scripts/setup-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f backend/.env ]] || { echo "Lancez d'abord ./scripts/setup-local.sh" >&2; exit 1; }

trap 'kill 0' INT TERM EXIT
(cd backend && npm run dev 2>&1 | sed -u 's/^/[api]  /') &
for _ in $(seq 1 60); do
  node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
(cd dashboard && pnpm dev 2>&1 | sed -u 's/^/[dash] /') &
(cd frontend && pnpm dev 2>&1 | sed -u 's/^/[web]  /') &

cat <<'MSG'

  Plateforme ............ http://localhost:3000
  Tableau de bord ....... http://localhost:3000/dashboard
  API (Swagger) ......... http://localhost:4000/api/docs
  Mot de passe démo ..... demo1234   (Ctrl+C pour tout arrêter)

MSG
wait
