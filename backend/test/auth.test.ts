import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { outbox } from '../src/common/notify.js'
import { ACCOUNTS, anon, app, login } from './helpers.js'

describe('Authentification', () => {
  it('refuse un mauvais mot de passe', async () => {
    const res = await anon().post('/api/auth/login').send({ email: ACCOUNTS.dean, password: 'mauvais' })
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS')
  })

  it('ouvre une session par cookie httpOnly et renvoie les rôles calculés côté serveur', async () => {
    const res = await anon().post('/api/auth/login').send({ email: ACCOUNTS.president, password: 'demo1234' })
    expect(res.status).toBe(200)
    const cookie = res.headers['set-cookie'][0]
    expect(cookie).toMatch(/r6_session=/)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(res.body.user.roles).toContain('president_comite')
  })

  it('les rôles auteur / évaluateur sont attribués par manifestation, pas globalement', async () => {
    const ev = await login(ACCOUNTS.evaluator)
    const me = (await ev.get('/api/auth/me')).body.user
    expect(me.roles).toContain('evaluateur') // membre du comité CIIA 2027
    expect(me.roles).toContain('organisateur')
    const author = await login(ACCOUNTS.author)
    expect((await author.get('/api/auth/me')).body.user.roles).not.toContain('evaluateur')
  })

  it('refuse de basculer vers un rôle non attribué (le rôle envoyé par le navigateur n’est jamais cru)', async () => {
    const agent = await login(ACCOUNTS.participant)
    const res = await agent.post('/api/auth/switch-role').send({ role: 'rectorat' })
    expect(res.status).toBe(403)
    const forged = await agent.post('/api/events/whatever/validations').send({ decision: 'valider' })
    expect([403, 404]).toContain(forged.status)
  })

  it('exige l’en-tête anti-CSRF pour les requêtes modifiantes', async () => {
    const agent = request.agent(app)
    await agent.post('/api/auth/login').send({ email: ACCOUNTS.organizer, password: 'demo1234' })
    const res = await agent.post('/api/notifications/read-all')
    expect(res.status).toBe(403)
    const ok = await agent.post('/api/notifications/read-all').set('X-R6-Client', 'test')
    expect(ok.status).toBe(200)
  })

  it('la déconnexion révoque la session côté serveur', async () => {
    const agent = await login(ACCOUNTS.ats)
    expect((await agent.get('/api/auth/me')).body.user).not.toBeNull()
    await agent.post('/api/auth/logout')
    expect((await agent.get('/api/auth/me')).body.user).toBeNull()
    expect((await agent.get('/api/notifications')).status).toBe(401)
  })

  it('création de compte auteur externe + politique de mot de passe', async () => {
    const weak = await anon().post('/api/auth/register').send({ firstName: 'Test', lastName: 'Auteur', email: 'new.author@ext.dz', password: 'abc', institution: 'Université de Béjaïa' })
    expect(weak.status).toBe(400)
    const res = await anon().post('/api/auth/register').send({ firstName: 'Test', lastName: 'Auteur', email: 'new.author@ext.dz', password: 'motdepasse1', institution: 'Université de Béjaïa' })
    expect(res.status).toBe(201)
    expect(res.body.user.roles).toEqual(expect.arrayContaining(['auteur', 'participant']))
    const dup = await anon().post('/api/auth/register').send({ firstName: 'X', lastName: 'Y', email: 'new.author@ext.dz', password: 'motdepasse1', institution: 'Université X' })
    expect(dup.status).toBe(409)
  })

  it('réinitialisation du mot de passe par jeton à usage unique', async () => {
    outbox.length = 0
    const res = await anon().post('/api/auth/forgot-password').send({ email: 'new.author@ext.dz' })
    expect(res.status).toBe(200)
    const unknown = await anon().post('/api/auth/forgot-password').send({ email: 'inconnu@nulle.part' })
    expect(unknown.body.message).toBe(res.body.message) // pas d'énumération de comptes
    const mail = outbox.find((m) => m.to === 'new.author@ext.dz')!
    const token = mail.text.match(/token=([\w-]+)/)![1]
    expect((await anon().post('/api/auth/reset-password').send({ token, password: 'nouveau2026' })).status).toBe(200)
    expect((await anon().post('/api/auth/reset-password').send({ token, password: 'nouveau2027' })).status).toBe(400)
    expect((await anon().post('/api/auth/login').send({ email: 'new.author@ext.dz', password: 'nouveau2026' })).status).toBe(200)
  })

  it('les routes protégées renvoient 401 sans session', async () => {
    for (const path of ['/api/events', '/api/submissions', '/api/registrations/mine', '/api/notifications']) {
      expect((await anon().get(path)).status).toBe(401)
    }
  })
})
