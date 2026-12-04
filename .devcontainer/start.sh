#!/usr/bin/env bash
# Démarre toute la plateforme R6 dans un GitHub Codespace (ou sur toute machine avec Docker).
# Les secrets sont générés au premier lancement, dans .env (jamais versionné).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${CODESPACE_NAME:-}" ]; then
  PUBLIC="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  SECURE=true
else
  PUBLIC="http://localhost:3000"
  SECURE=false
fi

if [ ! -f .env ]; then
  {
    echo "POSTGRES_USER=r6"
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
    echo "POSTGRES_DB=r6"
    echo "JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')"
    echo "PUBLIC_URL=${PUBLIC}"
    echo "COOKIE_SECURE=${SECURE}"
    echo "SEED_DEMO_DATA=true"
    # Mot de passe commun des comptes de démonstration, propre à ce Codespace
    echo "SEED_PASSWORD=Demo$(openssl rand -hex 4)"
    echo "AUTH_FAILURE_LIMIT=10"
  } > .env
  chmod 600 .env
fi
SEED_PASSWORD_VALUE=$(grep '^SEED_PASSWORD=' .env | cut -d= -f2-)

# docker-in-docker peut mettre quelques secondes à démarrer
for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done

echo "Construction et démarrage de la plateforme (10 à 15 minutes la première fois)…"
docker compose up -d --build

for _ in $(seq 1 180); do
  if curl -fsS -o /dev/null http://localhost:3000; then
    echo ""
    echo "============================================================"
    echo " Plateforme prête : ${PUBLIC}"
    echo " Tableau de bord   : ${PUBLIC}/dashboard"
    echo " Connexion         : « Personnel », par ex. doyen.fsi@univ-annaba.dz"
    echo " Mot de passe      : ${SEED_PASSWORD_VALUE}  (tous les comptes de démonstration)"
    echo " (à retrouver plus tard avec : bash .devcontainer/start.sh)"
    echo "============================================================"
    exit 0
  fi
  sleep 5
done
echo "La plateforme ne répond pas encore : lancez « docker compose logs » pour voir pourquoi."
