#!/usr/bin/env bash
# Lance l'API (port 4000) et le site (port 3000). Ctrl+C arrête tout. Préalable : ./scripts/setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f api/.env ]] || { echo "Lancez d'abord ./scripts/setup.sh" >&2; exit 1; }
trap 'kill 0' INT TERM EXIT
(cd api && npm run dev 2>&1 | sed -u 's/^/[api] /') &
(cd web && npm run dev 2>&1 | sed -u 's/^/[web] /') &
cat <<'MSG'

  Site ................. http://localhost:3000
  Mon espace ........... http://localhost:3000/espace
  API (Swagger) ........ http://localhost:4000/api/docs
  Mot de passe démo .... demo1234      (Ctrl+C pour arrêter)

MSG
wait
