import { describe, expect, it } from 'vitest'
import { ACCOUNTS, anon, login, proposal } from './helpers.js'

describe('M2 — EV-04 page publique', () => {
  it('n’apparaît qu’après la validation N3, sans connexion, sans données internes', async () => {
    const org = await login(ACCOUNTS.organizer)
    const ev = (await org.post('/api/events').send(proposal({ title: 'Séminaire public de test de publication', type: 'SEMINAR' }))).body
    const check = async () => (await anon().get(`/api/public/events/${ev.slug}`)).status
    expect(await check()).toBe(404) // brouillon
    await org.post(`/api/events/${ev.id}/submit`)
    expect(await check()).toBe(404) // attente N2
    await (await login(ACCOUNTS.dean)).post(`/api/events/${ev.id}/validations`).send({ decision: 'APPROVED', opinion: 'Avis favorable du doyen.', scientificValue: 4 })
    expect(await check()).toBe(404) // attente N3
    const list = (await anon().get('/api/public/events')).body as Array<{ slug: string }>
    expect(list.find((e) => e.slug === ev.slug)).toBeUndefined()
    await (await login(ACCOUNTS.rectorate)).post(`/api/events/${ev.id}/validations`).send({ decision: 'APPROVED', opinion: 'Budget validé par le rectorat.', budgetAllocated: 100000 })

    const res = await anon().get(`/api/public/events/${ev.slug}`)
    expect(res.status).toBe(200)
    expect(res.body.title).toBe('Séminaire public de test de publication')
    expect(res.body.themes.map((t: { name: string }) => t.name)).toEqual(['IA et pédagogie', 'Éthique', 'Évaluation des apprentissages'])
    expect(res.body.links.registration).toBe(`/evenements/${ev.slug}/inscription`)
    const raw = JSON.stringify(res.body)
    for (const secret of ['budget', 'opinion', 'rejectionReason', '@univ-annaba.dz', 'resources']) expect(raw).not.toContain(secret)
  })

  it('conférence de démonstration : 4 thèmes, comité de 6 membres dont 2 externes, appel ouvert, dates clés', async () => {
    const list = (await anon().get('/api/public/events?upcoming=true')).body as Array<{ slug: string; title: string }>
    const ciia = list.find((e) => e.title.includes('CIIA'))!
    const res = await anon().get(`/api/public/events/${ciia.slug}`)
    expect(res.body.themes).toHaveLength(4)
    expect(res.body.committee).toHaveLength(6)
    expect(res.body.committee.filter((m: { isExternal: boolean }) => m.isExternal)).toHaveLength(2)
    expect(res.body.committee[0].role).toBe('PRESIDENT')
    expect(res.body.committee[0].email).toBeUndefined()
    expect(res.body.cfp.open).toBe(true)
    expect(res.body.links.submission).toContain('/espace/soumissions/nouvelle')
    expect(res.body.importantDates.submissionDeadline).toBeTruthy()
    expect(res.body.titleEn).toMatch(/International Conference/)
  })

  it('cache public pour les visiteurs, jamais pour un utilisateur connecté ni pour un 404', async () => {
    const pub = await anon().get('/api/public/events')
    expect(pub.headers['cache-control']).toContain('public')
    expect((await anon().get('/api/public/events/inexistant')).headers['cache-control'] ?? '').not.toContain('public')
    expect((await (await login(ACCOUNTS.student)).get('/api/public/events')).headers['cache-control']).toBe('private, no-store')
  })
})
