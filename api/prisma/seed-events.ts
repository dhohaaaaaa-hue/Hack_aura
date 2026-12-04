/* Événements de démonstration (CDC § 6), complétés à chaque phase. */
import crypto from 'node:crypto'
import { prisma } from '../src/db.js'
import type { Category, Prisma } from '../src/generated/prisma/client.js'
import { randomCode } from '../src/lib/format.js'
import { weightedTotal } from '../src/lib/assignment.js'
import { anonymizePdf, buildPdf } from '../src/lib/pdf.js'
import { saveFile } from '../src/lib/storage.js'
import { accessKeyFor } from '../src/modules/registrations.js'
import { autoAssign } from '../src/modules/submissions.js'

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
      fees: fees(2000, 1000, 500),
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
  await seedSubmissions(ctx, ciia.id)
  await seedRegistrations(ctx, ciia.id)
  await seedAttendanceEvents(ctx, base, fees, themes)
  return { ciia }
}

// ───────── 12 soumissions de 3 institutions (CDC § 6) ─────────

const PAPERS: Array<[string, string, string[], number]> = [
  ['Réseaux de neurones légers pour la détection de défauts sur lignes de production', 'Nous proposons une architecture convolutionnelle compacte pour détecter les défauts de surface en temps réel sur des cartes embarquées, avec une précision comparable aux modèles lourds.', ['apprentissage profond', 'vision industrielle', 'systèmes embarqués'], 1],
  ['Segmentation d’images IRM cérébrales par apprentissage auto-supervisé', 'Cette étude évalue un pré-entraînement auto-supervisé sur des IRM non annotées, puis un affinage sur un petit jeu annoté, pour la segmentation des tumeurs cérébrales.', ['IRM', 'segmentation', 'auto-supervisé'], 3],
  ['Analyse de sentiments en arabe dialectal algérien sur les réseaux sociaux', 'Nous constituons un corpus de 40 000 messages en dialecte algérien et comparons des modèles de langue multilingues affinés pour l’analyse de sentiments.', ['arabe dialectal', 'analyse de sentiments', 'TAL'], 2],
  ['Prévision de la production photovoltaïque par réseaux récurrents', 'Nous comparons LSTM, GRU et Transformers pour la prévision à 24 heures de la production de centrales photovoltaïques du nord-est algérien.', ['énergie solaire', 'séries temporelles', 'LSTM'], 3],
  ['Apprentissage fédéré pour la confidentialité des données hospitalières', 'Un protocole d’apprentissage fédéré entre trois hôpitaux permet d’entraîner un modèle de diagnostic sans partager les dossiers des patients.', ['apprentissage fédéré', 'santé', 'confidentialité'], 3],
  ['Détection d’objets pour véhicules autonomes en conditions de tempête de sable', 'Nous construisons un jeu de données en conditions de faible visibilité et adaptons YOLO par augmentation de données physique.', ['détection d’objets', 'véhicule autonome', 'augmentation'], 1],
  ['Génération de résumés de textes juridiques en français', 'Nous évaluons des modèles génératifs pour résumer des décisions de justice, avec une métrique de fidélité aux faits juridiques.', ['résumé automatique', 'droit', 'modèles génératifs'], 2],
  ['Classification de cultures agricoles par imagerie satellitaire Sentinel-2', 'Une chaîne de traitement combine indices spectraux et forêts aléatoires pour cartographier les cultures de la plaine de Annaba.', ['télédétection', 'agriculture', 'Sentinel-2'], 1],
  ['Optimisation de la consommation énergétique des bâtiments par apprentissage par renforcement', 'Un agent d’apprentissage par renforcement pilote le chauffage et la climatisation et réduit de 18 % la consommation simulée.', ['apprentissage par renforcement', 'bâtiment', 'énergie'], 3],
  ['Reconnaissance de l’écriture manuscrite arabe ancienne', 'Nous adaptons un modèle CRNN à des manuscrits arabes du XIXe siècle numérisés, avec une étape de restauration d’image.', ['OCR', 'manuscrits arabes', 'patrimoine'], 1],
  ['Explicabilité des modèles de prédiction du diabète', 'Nous comparons SHAP et LIME sur un modèle de prédiction du diabète de type 2 et évaluons leur compréhension par des médecins.', ['IA explicable', 'diabète', 'SHAP'], 3],
  ['Questions-réponses sur des documents administratifs universitaires', 'Un système de recherche augmentée par génération répond aux questions des étudiants à partir des règlements universitaires.', ['RAG', 'questions-réponses', 'administration'], 2],
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seedSubmissions(ctx: any, eventId: string) {
  const { users, institutions } = ctx
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { themes: { orderBy: { position: 'asc' } }, criteria: true } })
  const sources = [
    { submitter: users.student, inst: institutions.ubma, authors: [['Yacine Merabet', 'y.merabet@univ-annaba.dz'], ['Imene Khelifi', 'i.khelifi@univ-annaba.dz']], aff: 'LRI, Université Badji Mokhtar – Annaba' },
    { submitter: users.authorUsthb, inst: institutions.usthb, authors: [['Lynda Kechiche', 'l.kechiche@usthb.dz'], ['Karim Ouali', 'k.ouali@usthb.dz']], aff: 'Laboratoire LRIA, USTHB – Alger' },
    { submitter: users.author, inst: institutions.guelma, authors: [['Walid Mansouri', 'w.mansouri@univ-guelma.dz'], ['Sara Djebbar', 's.djebbar@univ-guelma.dz']], aff: 'Université 8 Mai 1945 – Guelma' },
  ]
  for (const [i, [title, abstract, keywords, themeIdx]] of PAPERS.entries()) {
    const src = sources[i % 3]
    const pdf = await buildPdf((doc) => {
      doc.fontSize(16).text(title)
      doc.moveDown().fontSize(11).text(abstract)
      doc.moveDown().text('1. Introduction — texte de démonstration anonymisé.')
    }, { info: { Title: title, Author: src.authors[0][0], Subject: src.aff } })
    const [originalKey, anonymousKey] = await Promise.all([saveFile('submissions', pdf), saveFile('submissions-anon', await anonymizePdf(pdf))])
    await prisma.submission.create({
      data: {
        number: `CIIA${ev.startDate.getUTCFullYear()}-${String(i + 1).padStart(4, '0')}`,
        eventId,
        themeId: ev.themes[themeIdx].id, // 1 vision, 2 langage, 3 santé et énergie
        submitterId: src.submitter.id,
        title,
        abstract: `${abstract} Les résultats expérimentaux et une discussion des limites sont présentés.`,
        keywords,
        createdAt: daysFromNow(-30 + i),
        authors: { create: src.authors.map(([fullName, email], position) => ({ position, fullName, email, affiliation: src.aff, institutionId: src.inst.id })) },
        files: { create: { version: 1, originalKey, originalName: `article-${i + 1}.pdf`, anonymousKey, size: pdf.length } },
      },
    })
  }
  await autoAssign(eventId, null)

  // Évaluations rendues pour les 7 premières soumissions, deux décisions, deux évaluations en retard
  const subs = await prisma.submission.findMany({ where: { eventId }, include: { assignments: { orderBy: { label: 'asc' } } }, orderBy: { number: 'asc' } })
  const comments = [
    'Travail solide et bien positionné ; les expériences gagneraient à inclure une comparaison avec l’état de l’art récent.',
    'Contribution intéressante mais la méthodologie d’évaluation doit être détaillée et les jeux de données décrits.',
    'Article clair et original ; quelques coquilles à corriger et une figure à agrandir.',
  ]
  for (const [i, s] of subs.entries()) {
    if (i < 7) {
      for (const [j, a] of s.assignments.entries()) {
        const values = ev.criteria.map((c, k) => ({ c, v: 2 + ((i + j + k) % 4) }))
        await prisma.evaluation.create({
          data: {
            assignmentId: a.id,
            total: weightedTotal(values.map((x) => ({ value: x.v, weight: x.c.weight }))),
            recommendation: (i + j) % 3 === 0 ? 'MINOR_REVISION' : (i + j) % 3 === 1 ? 'ACCEPTED' : 'REJECTED',
            commentToAuthors: comments[(i + j) % 3],
            commentToCommittee: j === 0 ? 'Niveau correct pour une session orale.' : '',
            submittedAt: daysFromNow(-10 + i),
            scores: { create: values.map((x) => ({ criterionId: x.c.id, value: x.v })) },
          },
        })
        await prisma.assignment.update({ where: { id: a.id }, data: { status: 'DONE' } })
      }
    } else if (i === 7 || i === 8) {
      await prisma.assignment.update({ where: { id: s.assignments[0].id }, data: { dueAt: daysFromNow(-2) } })
    }
  }
  await prisma.submission.update({ where: { id: subs[0].id }, data: { status: 'ACCEPTED', decisionNote: 'Acceptée pour une présentation orale.', decidedAt: daysFromNow(-1) } })
  await prisma.submission.update({ where: { id: subs[1].id }, data: { status: 'MINOR_REVISION', decisionNote: 'Merci d’intégrer les remarques des évaluateurs.', decidedAt: daysFromNow(-1) } })
  for (const i of [2, 4]) await prisma.submission.update({ where: { id: subs[i].id }, data: { status: 'ACCEPTED', decisionNote: 'Acceptée pour une session de posters.', decidedAt: daysFromNow(-1) } })
  // Versions finales déposées pour deux des trois communications acceptées (M7, bonus).
  for (const i of [0, 2]) {
    const s = subs[i]
    const pdf = await buildPdf((doc) => {
      doc.fontSize(16).text(PAPERS[i][0])
      doc.moveDown().fontSize(10).text('Version finale — texte de démonstration.')
      doc.moveDown().fontSize(11).text(PAPERS[i][1])
      doc.addPage().text('2. Méthode et résultats — texte de démonstration.')
    })
    await prisma.submission.update({ where: { id: s.id }, data: { finalKey: await saveFile('finals', pdf), finalName: `version-finale-${s.number}.pdf`, finalAt: daysFromNow(0) } })
  }
}

// ───────── 30 inscriptions sur 3 catégories (CDC § 6) ─────────

const PEOPLE: Array<[string, string, string]> = [
  ['Amina', 'Boudiaf', 'Université Badji Mokhtar – Annaba'], ['Riad', 'Saadi', 'USTHB – Alger'], ['Nesrine', 'Hadjadj', 'Université de Constantine 1'],
  ['Mehdi', 'Larbi', 'Université 8 Mai 1945 – Guelma'], ['Lina', 'Cherif', 'Université Badji Mokhtar – Annaba'], ['Sofiane', 'Belkacem', 'Université de Sétif 1'],
  ['Kenza', 'Rahmani', 'École nationale polytechnique'], ['Hichem', 'Ziani', 'Université Badji Mokhtar – Annaba'], ['Meriem', 'Bensalem', 'Université de Béjaïa'],
  ['Anis', 'Djeddi', 'USTHB – Alger'], ['Ikram', 'Toumi', 'Université Badji Mokhtar – Annaba'], ['Bilal', 'Kaci', 'Université d’Oran 1'],
  ['Selma', 'Boukhari', 'Université de Tlemcen'], ['Nassim', 'Ferhat', 'Université Badji Mokhtar – Annaba'], ['Feriel', 'Messaoudi', 'Université de Skikda'],
  ['Adel', 'Haddad', 'Université de Batna 2'], ['Chaima', 'Ait Ali', 'Université de Tizi Ouzou'], ['Rami', 'Bouzidi', 'Université Badji Mokhtar – Annaba'],
  ['Yousra', 'Mekki', 'Université de Constantine 2'], ['Islem', 'Gacem', 'Université Badji Mokhtar – Annaba'], ['Hana', 'Slimani', 'Université El Tarf'],
  ['Walid', 'Benali', 'Université de Biskra'], ['Sarah', 'Lounis', 'Université Badji Mokhtar – Annaba'], ['Oussama', 'Brahimi', 'USTHB – Alger'],
  ['Dounia', 'Kherbache', 'Université de Souk Ahras'], ['Ayoub', 'Mebarki', 'Université Badji Mokhtar – Annaba'], ['Rania', 'Zouaoui', 'Université de Jijel'],
  ['Karim', 'Ouali', 'USTHB – Alger'],
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seedRegistrations(ctx: any, eventId: string) {
  const { users } = ctx
  await prisma.event.update({ where: { id: eventId }, data: { accommodationQuota: 20, accommodationInfo: 'Résidence universitaire Sidi Amar, chambres individuelles, navette vers le campus.' } })
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, include: { fees: true } })
  const price = (c: Category) => ev.fees.find((f) => f.category === c)!.amount
  const ascii = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '')
  const people = [
    { firstName: users.author.firstName, lastName: users.author.lastName, email: users.author.email, institution: 'Université 8 Mai 1945 – Guelma', userId: users.author.id, category: 'PRESENTER' as Category },
    { firstName: users.student.firstName, lastName: users.student.lastName, email: users.student.email, institution: 'Université Badji Mokhtar – Annaba', userId: users.student.id, category: 'STUDENT' as Category },
    ...PEOPLE.map(([firstName, lastName, institution], i) => ({
      firstName,
      lastName,
      institution,
      email: `${ascii(firstName)[0]}.${ascii(lastName)}@exemple.dz`,
      userId: null,
      // 8 présentateurs, 14 auditeurs, 8 étudiants au total
      category: (i < 7 ? 'PRESENTER' : i < 21 ? 'ATTENDEE' : 'STUDENT') as Category,
    })),
  ]
  const year = ev.startDate.getUTCFullYear()
  const providers = ['CIB', 'EDAHABIA', 'SATIM'] as const
  for (const [i, p] of people.entries()) {
    const paid = i < 24 // 24 payées, 6 en attente (dont 3 après un échec)
    const createdAt = daysFromNow(-25 + Math.floor(i / 2))
    const paidAt = new Date(createdAt.getTime() + 15 * 60_000)
    const reference = `INS-${year}-${randomCode(6)}`
    const reg = await prisma.registration.create({
      data: {
        reference,
        eventId,
        ...p,
        amount: price(p.category),
        status: paid ? 'PAID' : 'PENDING_PAYMENT',
        paidAt: paid ? paidAt : null,
        accessTokenHash: crypto.createHash('sha256').update(accessKeyFor(reference)).digest('hex'),
        qrToken: crypto.randomBytes(18).toString('base64url'),
        createdAt,
      },
    })
    const tx = (status: 'SUCCEEDED' | 'FAILED', at: Date, failureReason?: string) => ({
      reference: `TX-${randomCode(10)}`,
      idempotencyKey: crypto.randomUUID(),
      registrationId: reg.id,
      provider: providers[i % 3],
      amount: reg.amount,
      status,
      failureReason,
      cardLast4: status === 'SUCCEEDED' ? '4242' : '0002',
      webhookCount: 1,
      createdAt: at,
      completedAt: at,
    })
    if (i % 8 === 3 || i >= 27) await prisma.transaction.create({ data: tx('FAILED', new Date(createdAt.getTime() + 5 * 60_000), 'Paiement refusé par la banque (solde insuffisant)') })
    if (paid && i % 4 !== 1 && i < 23) await prisma.accommodation.create({ data: { eventId, registrationId: reg.id, nights: 2 + (i % 2) } })
    if (paid) {
      await prisma.transaction.create({ data: tx('SUCCEEDED', paidAt) })
      await prisma.document.create({ data: { kind: 'RECEIPT', eventId, registrationId: reg.id, verificationCode: randomCode(12), createdAt: paidAt } })
    }
  }
}

// ───────── M5 : un événement aujourd'hui (scan des badges) et un événement passé (attestations) ─────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seedAttendanceEvents(ctx: any, base: any, fees: any, themes: any) {
  const { users } = ctx
  const approved = (n2: string, n3: string, budget: number, code: string, at: number) => ({
    create: [
      { level: 'N2' as const, decision: 'APPROVED' as const, opinion: n2, scientificValue: 4, actorId: users.dean.id, createdAt: daysFromNow(at) },
      { level: 'N3' as const, decision: 'APPROVED' as const, opinion: n3, budgetAllocated: budget, budgetCode: code, actorId: users.rectorate.id, createdAt: daysFromNow(at + 3) },
    ],
  })
  const today = daysFromNow(0)
  const y = today.getUTCFullYear()
  const live = await prisma.event.create({
    data: {
      ...base,
      slug: `cybersecurite-${y}`,
      type: 'STUDY_DAY',
      title: 'Journée d’étude — Cybersécurité des systèmes d’information universitaires',
      description: 'Une journée pour faire le point sur les menaces qui visent les universités (hameçonnage, rançongiciels, fuites de données) et partager des pratiques de protection adaptées aux établissements.',
      objectives: 'Sensibiliser les personnels ; partager des retours d’expérience ; proposer une feuille de route.',
      resources: 'Salle des conférences de la faculté (150 places).',
      location: 'Salle des conférences, Faculté des sciences de l’ingénieur, Sidi Amar',
      startDate: today,
      endDate: today,
      budgetEstimated: 300_000,
      budgetAllocated: 250_000,
      budgetCode: `R6-${y}-FSI-CYBR`,
      status: 'APPROVED',
      submittedAt: daysFromNow(-40),
      publishedAt: daysFromNow(-33),
      organizerId: users.organizer.id,
      registrationDeadline: today,
      themes: themes(['Menaces et incidents', 'Protection des données', 'Sensibilisation']),
      fees: fees(2000, 1000, 500),
      validations: approved('Thème prioritaire pour la faculté.', 'Budget accordé.', 250_000, `R6-${y}-FSI-CYBR`, -36),
    },
  })
  const pastStart = daysFromNow(-20)
  const past = await prisma.event.create({
    data: {
      ...base,
      slug: `methodes-numeriques-${pastStart.getUTCFullYear()}`,
      type: 'SEMINAR',
      title: 'Séminaire — Méthodes numériques pour l’ingénierie',
      description: 'Séminaire de deux jours consacré aux méthodes des éléments finis, à l’optimisation et au calcul haute performance appliqués aux problèmes d’ingénierie.',
      objectives: 'Former les doctorants ; présenter les outils de calcul disponibles à l’université.',
      resources: 'Amphithéâtre A, salle de travaux pratiques informatiques.',
      location: 'Amphithéâtre A, campus Sidi Amar',
      startDate: pastStart,
      endDate: daysFromNow(-19),
      budgetEstimated: 400_000,
      budgetAllocated: 350_000,
      budgetCode: `R6-${pastStart.getUTCFullYear()}-FSI-MNUM`,
      status: 'APPROVED',
      submittedAt: daysFromNow(-70),
      publishedAt: daysFromNow(-60),
      organizerId: users.organizer.id,
      registrationDeadline: daysFromNow(-21),
      themes: themes(['Éléments finis', 'Optimisation', 'Calcul haute performance']),
      fees: fees(3000, 1500, 500),
      validations: approved('Séminaire utile aux doctorants.', 'Budget accordé.', 350_000, `R6-${pastStart.getUTCFullYear()}-FSI-MNUM`, -66),
    },
  })
  const ev = { live, past }
  const reg = async (event: typeof live, p: { firstName: string; lastName: string; email: string; institution: string; userId?: string | null; category: Category }, o: { paid: boolean; checkedIn?: boolean; certificate?: boolean }) => {
    const fee = await prisma.fee.findFirstOrThrow({ where: { eventId: event.id, category: p.category } })
    const reference = `INS-${event.startDate.getUTCFullYear()}-${randomCode(6)}`
    const paidAt = new Date(event.startDate.getTime() - 5 * 86400_000)
    const r = await prisma.registration.create({
      data: {
        reference,
        eventId: event.id,
        ...p,
        userId: p.userId ?? null,
        amount: fee.amount,
        status: o.paid ? 'PAID' : 'PENDING_PAYMENT',
        paidAt: o.paid ? paidAt : null,
        accessTokenHash: crypto.createHash('sha256').update(accessKeyFor(reference)).digest('hex'),
        qrToken: crypto.randomBytes(18).toString('base64url'),
        checkedInAt: o.checkedIn ? new Date(event.startDate.getTime() + 8 * 3600_000 + Math.floor(Math.random() * 90) * 60_000) : null,
        checkedInById: o.checkedIn ? users.ats.id : null,
        createdAt: new Date(paidAt.getTime() - 3600_000),
      },
    })
    if (o.paid && Number(fee.amount) > 0) await prisma.transaction.create({ data: { reference: `TX-${randomCode(10)}`, idempotencyKey: crypto.randomUUID(), registrationId: r.id, provider: 'CIB', amount: fee.amount, status: 'SUCCEEDED', cardLast4: '4242', webhookCount: 1, createdAt: paidAt, completedAt: paidAt } })
    if (o.paid) await prisma.document.create({ data: { kind: 'RECEIPT', eventId: event.id, registrationId: r.id, verificationCode: randomCode(12), createdAt: paidAt } })
    if (o.certificate) await prisma.document.create({ data: { kind: 'CERTIFICATE', eventId: event.id, registrationId: r.id, verificationCode: randomCode(12) } })
  }
  const ascii = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '')
  const guest = (i: number, category: Category) => {
    const [firstName, lastName, institution] = PEOPLE[i]
    return { firstName, lastName, institution, email: `${ascii(firstName)[0]}.${ascii(lastName)}@exemple.dz`, category }
  }
  const student = { firstName: users.student.firstName, lastName: users.student.lastName, email: users.student.email, institution: 'Université Badji Mokhtar – Annaba', userId: users.student.id, category: 'STUDENT' as Category }
  const author = { firstName: users.author.firstName, lastName: users.author.lastName, email: users.author.email, institution: 'Université 8 Mai 1945 – Guelma', userId: users.author.id, category: 'PRESENTER' as Category }

  // Aujourd'hui : 10 inscrits, 8 payés dont 3 déjà pointés ; l'étudiant de démo (payé) attend d'être scanné.
  await reg(ev.live, student, { paid: true })
  await reg(ev.live, author, { paid: true, checkedIn: true })
  for (let i = 0; i < 8; i++) await reg(ev.live, guest(i, i < 2 ? 'PRESENTER' : i < 6 ? 'ATTENDEE' : 'STUDENT'), { paid: i < 6, checkedIn: i < 2 })
  // Passé : 8 inscrits payés, 6 présents ; 4 attestations déjà délivrées, 2 à délivrer par l'organisateur.
  await reg(ev.past, student, { paid: true, checkedIn: true, certificate: true })
  await reg(ev.past, author, { paid: true, checkedIn: true, certificate: true })
  for (let i = 10; i < 16; i++) await reg(ev.past, guest(i, i < 12 ? 'PRESENTER' : 'ATTENDEE'), { paid: true, checkedIn: i < 14, certificate: i < 12 })
}
