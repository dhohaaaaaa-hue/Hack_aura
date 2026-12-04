#!/bin/sh
# Démarre l'API, puis le tableau de bord et le site, dans un seul conteneur (voir Dockerfile.render).
# APP_DIR permet de tester ce script hors conteneur.
set -e
APP_DIR="${APP_DIR:-/app}"
WEB_PORT="${PORT:-3000}"
# Adresse publique fournie par l'hébergeur (Render : RENDER_EXTERNAL_URL) si PUBLIC_URL n'est pas défini
export PUBLIC_URL="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$WEB_PORT}}"
export CORS_ORIGINS="${CORS_ORIGINS:-$PUBLIC_URL}"
export STORAGE_DIR="${STORAGE_DIR:-/tmp/r6-storage}"
mkdir -p "$STORAGE_DIR"

stop() { kill 0 2>/dev/null; exit 1; }
trap stop INT TERM

(cd "$APP_DIR/backend" && PORT=4000 NODE_OPTIONS="--max-old-space-size=200" ./scripts/docker-entrypoint.sh) &
API_PID=$!

# On attend que l'API réponde (migrations et jeu de démonstration au premier démarrage)
i=0
until node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; do
  i=$((i + 1))
  if ! kill -0 "$API_PID" 2>/dev/null; then echo "L'API s'est arrêtée au démarrage." >&2; exit 1; fi
  if [ "$i" -gt 300 ]; then echo "L'API ne répond pas." >&2; stop; fi
  sleep 2
done
echo "API prête."

(cd "$APP_DIR/dash" && PORT=3001 HOSTNAME=127.0.0.1 NODE_OPTIONS="--max-old-space-size=128" node server.js) &
cd "$APP_DIR/web" && PORT="$WEB_PORT" HOSTNAME=0.0.0.0 NODE_OPTIONS="--max-old-space-size=160" exec node server.js
