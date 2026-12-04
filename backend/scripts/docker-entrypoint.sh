#!/bin/sh
# Démarrage du conteneur API : migrations, données de démonstration si la base est vide, puis serveur.
set -e
npx prisma migrate deploy
if [ "${SEED_DEMO_DATA:-true}" = "true" ]; then
  USERS=$(node -e "
    const { Client } = require('pg');
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    c.connect().then(() => c.query('SELECT count(*)::int AS n FROM \"User\"')).then(r => { console.log(r.rows[0].n); return c.end() }).catch(() => { console.log(0); process.exit(0) });
  ")
  if [ "$USERS" = "0" ]; then
    echo "Base vide : chargement des données de démonstration"
    npx tsx prisma/seed.ts
  else
    echo "Base déjà initialisée ($USERS comptes) : données conservées"
  fi
fi
exec node dist/index.js
