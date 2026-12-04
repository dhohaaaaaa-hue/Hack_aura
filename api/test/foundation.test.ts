import { describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { MATRIX } from '../src/lib/rbac.js'
import { ACCOUNTS, anon, login } from './helpers.js'

describe('Phase 1 — authentification', () => {
  it('refuse un mauvais mot de passe avec un message neutre', async () => {
    const res = await anon().post('/api/auth/login').set('X-R6-Client', 't').send({ email: ACCOUNTS.organizer, password: 'faux' })
    expect(res.status).toBe(401)
    expect(res.body.error.message).toBe('E-mail ou mot de passe incorrect.')
  })

  it('valide les entrées (format d’erreur unique)', async () => {
    const res = await anon().post('/api/auth/login').set('X-R6-Client', 't').send({ email: 'pas-un-email' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.length).toBeGreaterThan(0)
  })

  it('ouvre une session par cookie httpOnly ; le profil vient de la base', async () => {
    const res = await anon().post('/api/auth/login').set('X-R6-Client', 't').send({ email: ACCOUNTS.dean, password: 'demo1234', profile: 'N3_RECTORATE' })
    expect(res.status).toBe(200)
    expect(res.body.profile).toBe('N2_FACULTY')
    expect(res.body.permissions.validateN2).toBe(true)
    expect(res.body.permissions.validateN3).toBe(false)
    const cookie = String(res.headers['set-cookie'])
    expect(cookie).toMatch(/r6_session=/)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
  })

  it('exige l’en-tête anti-CSRF sur les requêtes qui modifient', async () => {
    const res = await anon().post('/api/auth/login').send({ email: ACCOUNTS.dean, password: 'demo1234' })
    expect(res.status).toBe(403)
  })

  it('les routes privées renvoient 401 sans session', async () => {
    expect((await anon().get('/api/auth/me')).status).toBe(401)
  })

  it('la déconnexion révoque la session côté serveur', async () => {
    const a = await login(ACCOUNTS.organizer)
    expect((await a.get('/api/auth/me')).status).toBe(200)
    expect((await a.post('/api/auth/logout')).status).toBe(204)
    expect((await a.get('/api/auth/me')).status).toBe(401)
  })

  it('création d’un compte externe (jamais un profil universitaire)', async () => {
    const email = `ext.${Date.now()}@exemple.org`
    const res = await anon().post('/api/auth/register').set('X-R6-Client', 't').send({ email, password: 'motdepasse1', firstName: 'Ext', lastName: 'Erne', institution: 'Université de Test', profile: 'N3_RECTORATE' })
    expect(res.status).toBe(201)
    expect(res.body.profile).toBe('EXTERNAL')
    expect(res.body.permissions.events).toBe('none')
  })
})

describe('Phase 1 — RBAC (matrice du CDC § 3)', () => {
  it('reproduit la matrice du CDC', () => {
    const row = (m: 'events' | 'registrations') => (['A1_STUDENT', 'A2_TEACHER', 'A3_ATS', 'N1_DEPARTMENT', 'N2_FACULTY', 'N3_RECTORATE', 'N4_LAB_DIRECTOR'] as const).map((p) => MATRIX[m][p])
    expect(row('events')).toEqual(['none', 'full', 'partial', 'partial', 'full', 'full', 'full'])
    expect(row('registrations')).toEqual(['full', 'full', 'full', 'partial', 'partial', 'partial', 'partial'])
  })

  it('cinq comptes de démo au moins : organisateur, évaluateur, auteur externe, doyen N2, rectorat N3', async () => {
    for (const email of [ACCOUNTS.organizer, ACCOUNTS.evaluator, ACCOUNTS.author, ACCOUNTS.dean, ACCOUNTS.rectorate]) {
      const a = await login(email)
      expect((await a.get('/api/auth/me')).status).toBe(200)
    }
    const author = (await (await login(ACCOUNTS.author)).get('/api/auth/me')).body
    expect(author.profile).toBe('EXTERNAL')
  })

  it('seuls A2 et N4 proposent des événements', async () => {
    const can = async (email: string) => (await (await login(email)).get('/api/auth/me')).body.permissions.canPropose
    expect(await can(ACCOUNTS.organizer)).toBe(true)
    expect(await can(ACCOUNTS.labDirector)).toBe(true)
    expect(await can(ACCOUNTS.student)).toBe(false)
    expect(await can(ACCOUNTS.ats)).toBe(false)
    expect(await can(ACCOUNTS.dean)).toBe(false)
  })

  it('journal horodaté : la connexion est tracée ; le journal est refusé à un étudiant', async () => {
    await login(ACCOUNTS.student)
    const user = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.student } })
    const last = await prisma.activityLog.findFirst({ where: { actorId: user.id, action: 'auth.login' } })
    expect(last?.createdAt).toBeInstanceOf(Date)
    expect((await (await login(ACCOUNTS.student)).get('/api/activity')).status).toBe(403)
    expect((await (await login(ACCOUNTS.rectorate)).get('/api/activity')).status).toBe(200)
  })

  it('documentation OpenAPI disponible', async () => {
    const res = await anon().get('/api/openapi.json')
    expect(res.status).toBe(200)
    expect(Object.keys(res.body.paths)).toContain('/api/auth/login')
  })
})
