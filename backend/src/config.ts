import 'dotenv/config'

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`)
  return v
}

const isProd = process.env.NODE_ENV === 'production'
const isTest = process.env.NODE_ENV === 'test'
/** Hébergement serverless Vercel : disque éphémère, corps de requête limité à 4,5 Mo. */
const onVercel = !!process.env.VERCEL
/** Base Supabase : les fichiers vont en base, pour être lisibles depuis Vercel comme depuis un poste local. */
const onSupabase = /supabase\.(co|com)(:\d+)?\//.test(process.env.DATABASE_URL ?? '')

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  isProd,
  isTest,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: (() => {
    const s = required('JWT_SECRET', isProd ? undefined : 'dev-only-change-me-0123456789abcdef0123456789abcdef')
    if (isProd && s.length < 32) throw new Error('JWT_SECRET doit contenir au moins 32 caractères')
    return s
  })(),
  sessionHours: Number(process.env.SESSION_HOURS ?? 12),
  /** URL publique du frontend (liens e-mail, QR codes de vérification). */
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd,
  storageDir: process.env.STORAGE_DIR ?? './storage',
  onVercel,
  /** « db » : fichiers stockés dans PostgreSQL (Supabase, Vercel) ; « disk » : dossier local / volume Docker. */
  storageDriver: (process.env.STORAGE_DRIVER ?? (onVercel || onSupabase ? 'db' : 'disk')) as 'db' | 'disk',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? (onVercel ? 4 : 15)),
  /** Tâches planifiées appelées par Vercel Cron (GET /api/internal/cron, en-tête Authorization: Bearer CRON_SECRET). */
  cronSecret: process.env.CRON_SECRET ?? '',
  /** Tentatives d'authentification échouées tolérées par IP sur 15 minutes (anti force brute). */
  authFailureLimit: Number(process.env.AUTH_FAILURE_LIMIT ?? (isTest ? 1000 : onVercel ? 30 : 10)),
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.MAIL_FROM ?? 'R6 Manifestations scientifiques <no-reply@univ-annaba.dz>',
  },
  /** Passerelle de paiement simulée : délai avant que la passerelle « réponde ». */
  paymentSimulationDelayMs: Number(process.env.PAYMENT_SIMULATION_DELAY_MS ?? 0),
  schedulerEnabled: process.env.SCHEDULER_ENABLED !== 'false' && !isTest && !onVercel,
}
