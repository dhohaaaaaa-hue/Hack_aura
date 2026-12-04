import 'dotenv/config'

const isProd = process.env.NODE_ENV === 'production'
const secret = process.env.APP_SECRET ?? (isProd ? '' : 'dev-only-secret-change-me-0123456789abcdef')
if (secret.length < 32) throw new Error('APP_SECRET doit contenir au moins 32 caractères.')

export const config = {
  isProd,
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://r6:r6pass@localhost:5432/r6v2',
  secret,
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  storageDir: process.env.STORAGE_DIR ?? './storage',
  sessionHours: 12,
  maxUploadMb: 15,
}
