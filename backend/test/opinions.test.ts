/**
 * Avis consultatifs N1 (chef de département) / N4 (directeur de laboratoire) : versés à l'historique sans changer le statut.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { ACCOUNTS, inDays, login } from './helpers.js'

type Agent = Awaited<ReturnType<typeof login>>

describe('Avis consultatifs sur une demande de manifestation', () => {
  let labDirector: Agent, deptHead: Agent, author: Agent
  let eventId = ''

  beforeAll(async () => {
    labDirector = await login(ACCOUNTS.labDirector)
    deptHead = await login(ACCOUNTS.deptHead, 'chef_departement')
    author = await login(ACCOUNTS.author)
    const created = await labDirector.post('/api/events').send({
      title: 'Séminaire sur la cybersécurité des systèmes embarqués',
      type: 'Séminaire',
      description: 'Séminaire consacré aux menaces et aux contre-mesures pour les systèmes embarqués et l’Internet des objets.',
      objectives: ['Former les doctorants.'],
      themes: ['Sécurité', 'IoT'],
      responsible: 'Pr. Nabil Farah',
      startDate: inDays(40),
      endDate: inDays(40),
      location: 'Salle de conférences, Campus Sidi Amar',
      submissionDeadline: inDays(25),
      budget: 120000,
    })
    expect(created.status).toBe(201)
    eventId = created.body.id
  })

  it('refuse un avis tant que la demande n’est pas soumise', async () => {
    const res = await deptHead.post(`/api/events/${eventId}/opinions`).send({ opinion: 'favorable', comment: '' })
    expect(res.status).toBeGreaterThanOrEqual(400)
  })

  it('le chef de département émet un avis N1 sans changer le statut', async () => {
    expect((await labDirector.post(`/api/events/${eventId}/submit`)).body.status).toBe('attente_n2')
    const res = await deptHead.post(`/api/events/${eventId}/opinions`).send({ opinion: 'favorable', comment: 'Thématique prioritaire du département.' })
    expect(res.status).toBe(201)
    expect(res.body.status).toBe('attente_n2')
    const entries = res.body.history.map((h: { level: string; action: string }) => `${h.level}:${h.action}`)
    expect(entries).toContain('Chef de département (N1):Avis')
  })

  it('un avis réservé ou défavorable exige un motif', async () => {
    const res = await deptHead.post(`/api/events/${eventId}/opinions`).send({ opinion: 'defavorable', comment: 'non' })
    expect(res.status).toBe(400)
  })

  it('un utilisateur sans lien avec la structure ne peut pas émettre d’avis', async () => {
    const res = await author.post(`/api/events/${eventId}/opinions`).send({ opinion: 'favorable', comment: '' })
    expect(res.status).toBe(403)
  })
})
