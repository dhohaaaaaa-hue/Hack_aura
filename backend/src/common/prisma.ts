import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.js'
import { config } from '../config.js'

/**
 * Connexion PostgreSQL. Supabase : l'URL de connexion copiée depuis le tableau de bord suffit
 * (pooler « transaction » port 6543 recommandé sur Vercel). Le chiffrement TLS est imposé ; le certificat
 * est vérifié si DATABASE_CA_CERT (certificat racine Supabase, PEM) est fourni.
 */
export function pgOptions(url: string) {
  const u = new URL(url)
  const supabase = /(^|\.)supabase\.(co|com)$/.test(u.hostname)
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n')
  // Paramètres propres à d'autres clients, inconnus du pilote pg
  u.searchParams.delete('pgbouncer')
  u.searchParams.delete('connection_limit')
  let ssl: { rejectUnauthorized: boolean; ca?: string } | undefined
  if (supabase || ca) {
    u.searchParams.delete('sslmode')
    u.searchParams.delete('sslrootcert')
    ssl = ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: false }
  }
  // Fonction serverless : une connexion par instance, le pooler Supabase mutualise
  return { connectionString: u.toString(), ssl, max: config.onVercel ? 1 : 10 }
}

export const prisma = new PrismaClient({ adapter: new PrismaPg(pgOptions(config.databaseUrl)) })

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]
export type Db = typeof prisma | Tx
