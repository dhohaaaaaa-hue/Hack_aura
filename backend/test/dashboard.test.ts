/**
 * Tableau de bord séparé : accès et périmètre calculés par le serveur selon le rôle en base,
 * gestion (objectifs annuels) réservée au Rectorat et à l'administrateur.
 */
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/common/prisma.js'
import { ACCOUNTS, anon, login } from './helpers.js'

const overview = async (identifier: string, role?: string, qs = '') => {
  const a = await login(identifier, role)
  return a.get(`/api/dashboard/overview${qs}`)
}

describe('Tableau de bord — accès', () => {
  it('refuse les visiteurs non connectés', async () => {
    expect((await anon().get('/api/dashboard/overview')).status).toBe(401)
  })

  it('refuse étudiants, auteurs externes et participants', async () => {
    for (const id of [ACCOUNTS.participant, ACCOUNTS.author, ACCOUNTS.laurent]) {
      const res = await overview(id)
      expect(res.status, id).toBe(403)
    }
  })

  it('ignore un rôle demandé par le navigateur que le compte ne possède pas', async () => {
    const a = await login(ACCOUNTS.participant)
    const sw = await a.post('/api/auth/switch-role').send({ role: 'rectorat' })
    expect(sw.status).toBe(403)
    expect((await a.get('/api/dashboard/overview')).status).toBe(403)
  })

  it('Rectorat : toute l’université, finances, gestion autorisée, aucun brouillon', async () => {
    const res = await overview(ACCOUNTS.rectorate)
    expect(res.status).toBe(200)
    expect(res.body.scope).toMatchObject({ level: 'university', canManage: true, financial: true, scientific: true })
    expect(res.body.kpis.finance).toBeDefined()
    expect(res.body.events.every((e: { status: string }) => e.status !== 'brouillon')).toBe(true)
    const faculties = new Set(res.body.events.map((e: { faculty: string }) => e.faculty))
    expect(faculties.size).toBeGreaterThan(1)
  })

  it('Doyen : uniquement sa faculté ; le filtre ne peut pas élargir le périmètre', async () => {
    const res = await overview(ACCOUNTS.dean)
    expect(res.status).toBe(200)
    expect(res.body.scope).toMatchObject({ level: 'faculty', canManage: false, financial: true })
    const dean = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.dean }, include: { roles: true } })
    const fsi = await prisma.faculty.findUniqueOrThrow({ where: { id: dean.roles.find((r) => r.role === 'DEAN')!.facultyId! } })
    for (const e of res.body.events) expect(e.faculty).toBe(fsi.name)
    const other = await prisma.faculty.findFirstOrThrow({ where: { id: { not: fsi.id }, events: { some: { status: { not: 'DRAFT' } } } } })
    const widened = await overview(ACCOUNTS.dean, undefined, `?facultyId=${other.id}`)
    expect(widened.status).toBe(200)
    expect(widened.body.events).toHaveLength(0)
  })

  it('Chef de département (N1, ◎) : son département, en lecture seule, sans gestion', async () => {
    const res = await overview(ACCOUNTS.deptHead)
    expect(res.status).toBe(200)
    expect(res.body.scope).toMatchObject({ level: 'department', financial: true, canManage: false })
    const head = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.deptHead }, include: { roles: true } })
    const depId = head.roles.find((r) => r.role === 'DEPARTMENT_HEAD')!.departmentId!
    const ids = res.body.events.map((e: { id: string }) => e.id)
    expect(await prisma.event.count({ where: { id: { in: ids }, departmentId: { not: depId } } })).toBe(0)
    expect(res.body.events.every((e: { finalReport: boolean }) => !e.finalReport)).toBe(true)
  })

  it('Directeur de laboratoire : son laboratoire uniquement', async () => {
    const res = await overview(ACCOUNTS.labDirector)
    expect(res.status).toBe(200)
    expect(res.body.scope.level).toBe('laboratory')
    for (const e of res.body.events) expect(e.laboratory).toMatch(/LRI/)
  })

  it('Organisatrice : ses propres manifestations', async () => {
    const res = await overview(ACCOUNTS.organizer)
    expect(res.status).toBe(200)
    expect(res.body.scope.level).toBe('organizer')
    const me = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.organizer } })
    const ids = res.body.events.map((e: { id: string }) => e.id)
    const owned = await prisma.event.count({ where: { id: { in: ids }, organizerId: me.id } })
    const presided = await prisma.committeeMember.count({ where: { eventId: { in: ids }, userId: me.id, role: 'PRESIDENT' } })
    expect(owned + presided).toBeGreaterThanOrEqual(ids.length)
  })

  it('Agent ATS : présences seulement, ni finances ni évaluation', async () => {
    const res = await overview(ACCOUNTS.ats)
    expect(res.status).toBe(200)
    expect(res.body.scope).toMatchObject({ level: 'attendance', financial: false, scientific: false })
    expect(res.body.kpis.submissions).toBeUndefined()
    expect(res.body.kpis.finance).toBeUndefined()
    expect(res.body.charts.submissionsByStatus).toBeUndefined()
  })
})

describe('Tableau de bord — gestion des objectifs', () => {
  const body = { events: 40, participants: 2500, submissions: 300, budgetEnvelope: 12_000_000 }

  it('seuls le Rectorat et l’administrateur modifient les objectifs', async () => {
    for (const id of [ACCOUNTS.dean, ACCOUNTS.deptHead, ACCOUNTS.labDirector, ACCOUNTS.organizer, ACCOUNTS.ats, ACCOUNTS.participant]) {
      const a = await login(id)
      expect((await a.put('/api/dashboard/targets/2031').send(body)).status, id).toBe(403)
    }
    const r = await login(ACCOUNTS.rectorate)
    const ok = await r.put('/api/dashboard/targets/2031').send(body)
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({ year: 2031, events: 40, canManage: true })
    const adm = await login('admin@univ-annaba.dz')
    expect((await adm.put('/api/dashboard/targets/2031').send({ ...body, events: 41 })).status).toBe(200)
    const logged = await prisma.auditLog.count({ where: { action: 'dashboard.targets', entityId: '2031' } })
    expect(logged).toBeGreaterThanOrEqual(2)
  })

  it('valide le corps et refuse la modification sans en-tête CSRF', async () => {
    const r = await login(ACCOUNTS.rectorate)
    expect((await r.put('/api/dashboard/targets/2031').send({ ...body, events: -1 })).status).toBe(400)
    expect((await r.put('/api/dashboard/targets/1500').send(body)).status).toBe(400)
    const noCsrf = await r.put('/api/dashboard/targets/2031').set('X-R6-Client', '').send(body)
    expect(noCsrf.status).toBe(403)
  })

  it('le budget cible est masqué pour les rôles sans accès financier', async () => {
    const d = await login(ACCOUNTS.ats)
    const t = await d.get('/api/dashboard/targets/2031')
    expect(t.status).toBe(200)
    expect(t.body.budgetEnvelope).toBeNull()
    expect(t.body.canManage).toBe(false)
  })
})

describe('Tableau de bord — export CSV', () => {
  it('exporte le périmètre, neutralise les formules et masque les budgets à l’ATS', async () => {
    const d = await login(ACCOUNTS.ats)
    const res = await d.get('/api/dashboard/export.csv')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/text\/csv/)
    expect(res.text).not.toMatch(/Budget/)
    const lines = res.text.split('\r\n').slice(1)
    for (const l of lines) expect(l).not.toMatch(/;"[=+@]/)
    expect((await anon().get('/api/dashboard/export.csv')).status).toBe(401)
  })
})

describe('Tableau de bord du président du comité (CO-06)', () => {
  it('avancement, notes et décisions, sans identité des auteurs ni des évaluateurs', async () => {
    const p = await login(ACCOUNTS.president)
    const res = await p.get('/api/dashboard/committee')
    expect(res.status).toBe(200)
    expect(res.body.events.length).toBeGreaterThan(0)
    const ev = res.body.events[0]
    expect(ev.progress).toHaveProperty('assigned')
    expect(ev.submissions.length).toBeGreaterThan(0)
    const json = JSON.stringify(res.body)
    for (const leak of ['Hamdi', 'Laurent', 'Chaouch', 'r.hamdi', 'Walid', 'Kechiche', 'univ-guelma', 'usthb.dz', 'evaluatorId', 'email']) expect(json, leak).not.toContain(leak)
  })

  it('refusé aux rôles qui ne pilotent aucun comité', async () => {
    for (const id of [ACCOUNTS.dean, ACCOUNTS.laurent, ACCOUNTS.author, ACCOUNTS.participant, ACCOUNTS.ats]) {
      const a = await login(id)
      expect((await a.get('/api/dashboard/committee')).status, id).toBe(403)
    }
  })

  it('relance les évaluateurs en retard, une fois par 24 h, et refuse les autres rôles', async () => {
    const president = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNTS.president } })
    const member = await prisma.committeeMember.findFirstOrThrow({ where: { userId: president.id, role: 'PRESIDENT', event: { status: 'APPROVED' } } })
    const a = await prisma.evaluatorAssignment.findFirstOrThrow({ where: { status: 'ASSIGNED', submission: { eventId: member.eventId } } })
    await prisma.evaluatorAssignment.update({ where: { id: a.id }, data: { dueAt: new Date(Date.now() - 2 * 86400_000), remindedAt: null } })
    const before = await prisma.notification.count({ where: { userId: a.evaluatorId, type: 'evaluation.reminder' } })

    const dean = await login(ACCOUNTS.dean)
    expect((await dean.post(`/api/dashboard/committee/${member.eventId}/remind`)).status).toBe(403)

    const p = await login(ACCOUNTS.president)
    const view = await p.get('/api/dashboard/committee')
    const ev = view.body.events.find((e: { id: string }) => e.id === member.eventId)
    expect(ev.progress.late).toBeGreaterThanOrEqual(1)
    const first = await p.post(`/api/dashboard/committee/${member.eventId}/remind`)
    expect(first.status).toBe(200)
    expect(first.body.reminded).toBeGreaterThanOrEqual(1)
    expect(await prisma.notification.count({ where: { userId: a.evaluatorId, type: 'evaluation.reminder' } })).toBe(before + 1)
    const again = await p.post(`/api/dashboard/committee/${member.eventId}/remind`)
    expect(again.body).toMatchObject({ reminded: 0 })
    expect(again.body.skipped).toBeGreaterThanOrEqual(1)
    expect(await prisma.auditLog.count({ where: { action: 'committee.remind', entityId: member.eventId } })).toBeGreaterThanOrEqual(2)
  })
})

describe('Rapport final (PO-04)', () => {
  it('proposé au Rectorat et au doyen pour les manifestations terminées, téléchargeable', async () => {
    const r = await login(ACCOUNTS.rectorate)
    const res = await r.get('/api/dashboard/overview')
    const ended = res.body.events.filter((e: { phase: string }) => e.phase === 'terminee')
    expect(ended.length).toBeGreaterThan(0)
    expect(ended.every((e: { finalReport: boolean }) => e.finalReport)).toBe(true)
    const pdf = await r.get(`/api/events/${ended[0].id}/final-report`)
    expect(pdf.status).toBe(200)
    expect(pdf.headers['content-type']).toMatch(/pdf/)
  })
})
