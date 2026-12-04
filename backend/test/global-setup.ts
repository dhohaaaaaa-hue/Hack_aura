import { execSync } from 'node:child_process'

/** Base de test dédiée : migrations appliquées (deploy) puis jeu de démonstration (le seed vide les tables). */
export default function setup() {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://r6:r6pass@localhost:5432/r6_test',
    STORAGE_DIR: './storage-test',
    // Base de test dédiée : réinitialisation autorisée, mot de passe commun connu des tests
    SEED_ALLOW_RESET: 'true',
    SEED_PASSWORD: 'demo1234',
    SEED_CREDENTIALS_FILE: './storage-test/seed-accounts.local.json',
  }
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' })
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' })
}
