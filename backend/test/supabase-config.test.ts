/** Connexion Supabase : TLS imposé, paramètres propres à d'autres clients retirés. */
import { describe, expect, it } from 'vitest'
import { pgOptions } from '../src/common/prisma.js'

describe('Connexion PostgreSQL (Supabase)', () => {
  it('URL du pooler Supabase : chiffrement TLS, paramètres pgbouncer retirés', () => {
    const o = pgOptions('postgresql://postgres.abcd:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require')
    expect(o.ssl).toEqual({ rejectUnauthorized: false })
    expect(o.connectionString).not.toMatch(/pgbouncer|sslmode/)
    expect(o.connectionString).toMatch(/pooler\.supabase\.com:6543\/postgres$/)
  })
  it('URL directe Supabase : chiffrement TLS', () => {
    expect(pgOptions('postgresql://postgres:secret@db.abcd.supabase.co:5432/postgres').ssl).toBeTruthy()
  })
  it('PostgreSQL local : inchangé', () => {
    const o = pgOptions('postgresql://r6:r6pass@localhost:5432/r6')
    expect(o.ssl).toBeUndefined()
    expect(o.connectionString).toBe('postgresql://r6:r6pass@localhost:5432/r6')
  })
})
