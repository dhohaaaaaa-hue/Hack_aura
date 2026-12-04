import { execSync } from 'node:child_process'

/** Base de test dédiée : migrations puis jeu de démonstration. */
export default function setup() {
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://r6:r6pass@localhost:5432/r6v2_test', STORAGE_DIR: './storage-test', APP_SECRET: 'test-secret-0123456789abcdef0123456789abcdef' }
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' })
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' })
}
