/* Événements de démonstration (CDC § 6), complétés à chaque phase. */
import { prisma } from '../src/db.js'
import type { Prisma } from '../src/generated/prisma/client.js'

const daysFromNow = (n: number) => {
  const x = new Date()
  x.setUTCHours(0, 0, 0, 0)
  x.setUTCDate(x.getUTCDate() + n)
  return x
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function seedDemoEvents(ctx: any) {
  const { users, fsi, info, lri } = ctx
  const base = { facultyId: fsi.id, departmentId: info.id, laboratoryId: lri.id }
  const fees = (p: number, a: number, s: number) => ({ create: [{ category: 'PRESENTER' as const, amount: p }, { category: 'ATTENDEE' as const, amount: a }, { category: 'STUDENT' as const, amount: s }] })
  const themes = (names: string[]) => ({ create: names.map((name, position) => ({ name, position })) })

  // 1. Conférence en cours d'appel à communications (jeu de données du CDC § 6)
  const ciiaStart = daysFromNow(75)
  const ciia = await prisma.event.create({
    data: {
      ...base,
      slug: `ciia-${ciiaStart.getUTCFullYear()}`,
      type: 'INTERNATIONAL_CONFERENCE',
      title: `Conférence internationale sur l’intelligence artificielle et ses applications (CIIA ${ciiaStart.getUTCFullYear()})`,
      titleEn: `International Conference on Artificial Intelligence and its Applications (CIIA ${ciiaStart.getUTCFullYear()})`,
      description:
        'La CIIA réunit chercheurs, doctorants et industriels autour des avancées récentes de l’intelligence artificielle : apprentissage automatique, vision, traitement du langage et applications à la santé et à l’énergie. Deux jours de conférences plénières, de sessions orales et de posters.',
      descriptionEn:
        'CIIA brings together researchers, PhD students and industry around recent advances in artificial intelligence: machine learning, computer vision, natural language processing and applications to health and energy. Two days of keynotes, oral sessions and posters.',
      objectives: 'Diffuser les travaux récents en IA ; favoriser les collaborations nationales et internationales ; valoriser les travaux des doctorants.',
      resources: 'Auditorium central (400 places), deux salles de sessions parallèles, matériel de visioconférence.',
      location: 'Auditorium central, campus Sidi Amar, Annaba',
      startDate: ciiaStart,
      endDate: daysFromNow(76),
      budgetEstimated: 2_500_000,
      budgetAllocated: 2_000_000,
      budgetCode: `R6-${ciiaStart.getUTCFullYear()}-FSI-CIIA`,
      status: 'APPROVED',
      submittedAt: daysFromNow(-60),
      publishedAt: daysFromNow(-50),
      organizerId: users.organizer.id,
      cfpOpen: true,
      submissionDeadline: new Date(daysFromNow(20).getTime() + 22 * 3600_000 + 59 * 60_000), // 23:59, heure d'Alger
      reviewDeadline: daysFromNow(40),
      notificationDate: daysFromNow(45),
      registrationDeadline: daysFromNow(70),
      reviewersPerSubmission: 2,
      themes: themes(['Apprentissage automatique', 'Vision par ordinateur', 'Traitement automatique du langage', 'IA pour la santé et l’énergie']),
      fees: fees(12000, 5000, 2500),
      criteria: {
        create: [
          { label: 'Originalité', weight: 30, position: 0 },
          { label: 'Rigueur scientifique', weight: 30, position: 1 },
          { label: 'Pertinence pour la conférence', weight: 20, position: 2 },
          { label: 'Clarté de la rédaction', weight: 20, position: 3 },
        ],
      },
      validations: {
        create: [
          { level: 'N2', decision: 'APPROVED', opinion: 'Conférence de référence pour la faculté ; ressources disponibles.', scientificValue: 5, resourcesNote: 'Auditorium réservé.', actorId: users.dean.id, createdAt: daysFromNow(-55) },
          { level: 'N3', decision: 'APPROVED', opinion: 'Budget accordé à hauteur de 2 000 000 DA.', budgetAllocated: 2_000_000, budgetCode: `R6-${ciiaStart.getUTCFullYear()}-FSI-CIIA`, actorId: users.rectorate.id, createdAt: daysFromNow(-50) },
        ],
      },
    },
  })
  const committee: Array<[string, 'PRESIDENT' | 'EVALUATOR', boolean]> = [
    [users.president.id, 'PRESIDENT', false],
    [users.evaluator.id, 'EVALUATOR', false],
    [users.evaluator2.id, 'EVALUATOR', false],
    [users.evaluator3.id, 'EVALUATOR', false],
    [users.externalLyon.id, 'EVALUATOR', true],
    [users.externalSfax.id, 'EVALUATOR', true],
  ]
  for (const [userId, role, isExternal] of committee) await prisma.committeeMember.create({ data: { eventId: ciia.id, userId, role, isExternal } })
  const logs: Prisma.ActivityLogCreateManyInput[] = [
    { actorId: users.organizer.id, action: 'event.created', entity: 'event', entityId: ciia.id, createdAt: daysFromNow(-62) },
    { actorId: users.organizer.id, action: 'event.submitted', entity: 'event', entityId: ciia.id, createdAt: daysFromNow(-60) },
    { actorId: users.dean.id, action: 'event.n2.approved', entity: 'event', entityId: ciia.id, createdAt: daysFromNow(-55) },
    { actorId: users.rectorate.id, action: 'event.n3.approved', entity: 'event', entityId: ciia.id, createdAt: daysFromNow(-50) },
  ]

  // 2. Dossiers à chaque étape du circuit W1
  const pendingN2 = await prisma.event.create({
    data: {
      ...base,
      slug: 'workshop-cybersecurite-iot',
      type: 'WORKSHOP',
      title: 'Workshop sur la cybersécurité des objets connectés',
      description: 'Atelier pratique sur l’analyse des vulnérabilités des objets connectés, avec démonstrations et travaux dirigés pour doctorants et enseignants.',
      objectives: 'Former les doctorants aux tests d’intrusion IoT ; constituer un réseau régional.',
      resources: 'Salle TP 3 (30 postes), 10 kits Raspberry Pi.',
      location: 'Salle TP 3, Département d’Informatique',
      startDate: daysFromNow(50),
      endDate: daysFromNow(51),
      budgetEstimated: 400_000,
      status: 'PENDING_N2',
      submittedAt: daysFromNow(-2),
      organizerId: users.labDirector.id,
      themes: themes(['Vulnérabilités matérielles', 'Protocoles sécurisés', 'Détection d’intrusion']),
      fees: fees(3000, 2000, 500),
    },
  })
  const pendingN3 = await prisma.event.create({
    data: {
      ...base,
      slug: 'seminaire-gestion-electronique-documents',
      type: 'SEMINAR',
      title: 'Séminaire sur la gestion électronique des documents',
      description: 'Séminaire consacré à la dématérialisation des processus administratifs universitaires et à l’archivage numérique.',
      objectives: 'Présenter les outils de GED ; partager les retours d’expérience des établissements.',
      location: 'Salle des conférences, Faculté des Sciences de l’Ingéniorat',
      startDate: daysFromNow(35),
      endDate: daysFromNow(35),
      budgetEstimated: 150_000,
      status: 'PENDING_N3',
      submittedAt: daysFromNow(-6),
      organizerId: users.organizer.id,
      laboratoryId: null,
      themes: themes(['Dématérialisation', 'Archivage numérique']),
      fees: fees(0, 0, 0),
      validations: { create: [{ level: 'N2', decision: 'APPROVED', opinion: 'Sujet utile pour la faculté ; salle disponible.', scientificValue: 3, resourcesNote: 'Salle des conférences réservée.', actorId: users.dean.id, createdAt: daysFromNow(-3) }] },
    },
  })
  const rejected = await prisma.event.create({
    data: {
      ...base,
      slug: 'journee-etude-robotique',
      type: 'STUDY_DAY',
      title: 'Journée d’étude sur la robotique éducative',
      description: 'Journée d’échanges sur l’usage des robots programmables dans l’enseignement de l’algorithmique au lycée et à l’université.',
      objectives: 'Partager des séquences pédagogiques.',
      location: 'Amphithéâtre C',
      startDate: daysFromNow(60),
      endDate: daysFromNow(60),
      budgetEstimated: 900_000,
      status: 'REJECTED',
      rejectionReason: 'Budget disproportionné pour une journée d’étude ; merci de le réduire et de préciser les intervenants.',
      submittedAt: daysFromNow(-10),
      organizerId: users.organizer.id,
      themes: themes(['Robotique', 'Didactique']),
      fees: fees(2000, 1000, 0),
      validations: { create: [{ level: 'N2', decision: 'REJECTED', opinion: 'Budget disproportionné pour une journée d’étude ; merci de le réduire et de préciser les intervenants.', actorId: users.dean.id, createdAt: daysFromNow(-8) }] },
    },
  })
  await prisma.event.create({
    data: {
      ...base,
      slug: 'conference-nationale-reseaux',
      type: 'NATIONAL_CONFERENCE',
      title: 'Conférence nationale sur les réseaux et systèmes distribués',
      description: 'Brouillon en préparation : conférence nationale sur les réseaux de nouvelle génération et les systèmes distribués.',
      objectives: 'Réunir la communauté nationale des réseaux.',
      location: 'Auditorium central',
      startDate: daysFromNow(150),
      endDate: daysFromNow(151),
      budgetEstimated: 1_200_000,
      organizerId: users.organizer.id,
      themes: themes(['Réseaux 5G', 'Cloud et edge computing']),
      fees: fees(8000, 4000, 1500),
    },
  })
  logs.push(
    { actorId: users.labDirector.id, action: 'event.submitted', entity: 'event', entityId: pendingN2.id, createdAt: daysFromNow(-2) },
    { actorId: users.dean.id, action: 'event.n2.approved', entity: 'event', entityId: pendingN3.id, createdAt: daysFromNow(-3) },
    { actorId: users.dean.id, action: 'event.n2.rejected', entity: 'event', entityId: rejected.id, createdAt: daysFromNow(-8) },
  )
  await prisma.activityLog.createMany({ data: logs })
  return { ciia }
}
