import { describe, expect, it } from 'vitest'
import { prisma } from '../src/db.js'
import { ACCOUNTS, login } from './helpers.js'

describe('Tableau de bord N1 / N2 / N3', () => {
  it('est refusé aux autres profils', async () => {
    for (const who of [ACCOUNTS.student, ACCOUNTS.organizer, ACCOUNTS.ats, ACCOUNTS.externalLyon]) {
      expect((await (await login(who)).get('/api/dashboard')).status).toBe(403)
    }
  })

  it('N3 voit toute l’université, N2 sa faculté, N1 son département', async () => {
    const all = (await (await login(ACCOUNTS.rectorate)).get('/api/dashboard')).body
    expect(all.scope).toBe('université')
    expect(all.kpis.events).toBe(await prisma.event.count())
    expect(all.faculties.length).toBeGreaterThan(1)

    const dean = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.dean } })
    const n2 = (await (await login(ACCOUNTS.dean)).get('/api/dashboard')).body
    expect(n2.kpis.events).toBe(await prisma.event.count({ where: { facultyId: dean.facultyId! } }))
    expect(n2.faculties).toEqual([])
    // Le doyen d'une autre faculté ne voit pas ces événements.
    const fs = (await (await login(ACCOUNTS.deanFs)).get('/api/dashboard')).body
    expect(fs.events.map((e: { title: string }) => e.title).some((t: string) => t.includes('CIIA'))).toBe(false)

    const head = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.department } })
    const n1 = (await (await login(ACCOUNTS.department)).get('/api/dashboard')).body
    expect(n1.kpis.events).toBe(await prisma.event.count({ where: { departmentId: head.departmentId! } }))
  })

  it('agrège inscriptions, présence, recettes, validations, étudiants et historique', async () => {
    const d = (await (await login(ACCOUNTS.rectorate)).get('/api/dashboard')).body
    const ciia = d.events.find((e: { title: string }) => e.title.includes('CIIA'))
    expect(ciia.registrations).toBeGreaterThanOrEqual(30)
    expect(ciia.submissions).toBeGreaterThanOrEqual(12)
    expect(d.kpis.paid).toBeLessThanOrEqual(d.kpis.registrations)
    expect(d.kpis.revenue).toBeGreaterThan(0)
    expect(d.kpis.present).toBeGreaterThan(0)
    expect(d.perMonth).toHaveLength(6)
    expect(d.validations.some((v: { level: string; opinion: string }) => v.level === 'N2' && v.opinion.length > 0)).toBe(true)
    expect(d.studentRegistrations.length).toBeGreaterThan(0)
    expect(d.teachers.some((t: { name: string }) => t.name === 'Amel Bouzid')).toBe(true)
    expect(d.history.length).toBeGreaterThan(0)
    // Filtre par faculté pour le rectorat.
    const fsi = d.faculties.find((f: { name: string }) => f.name.includes('Ingéniorat'))
    const f = (await (await login(ACCOUNTS.rectorate)).get('/api/dashboard').query({ facultyId: fsi.id })).body
    expect(f.kpis.events).toBe(await prisma.event.count({ where: { facultyId: fsi.id } }))
  })
})
