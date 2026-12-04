/**
 * Données de démonstration — conformes au cahier des charges R6 :
 *  - 1 conférence ouverte aux soumissions (CIIA 2027) avec 4+ thématiques,
 *  - un comité de 6 membres dont 2 externes,
 *  - 12 soumissions provenant de 3 établissements différents (affectées automatiquement, double aveugle),
 *  - 30 participants inscrits répartis sur les 3 catégories (communicant, auditeur, étudiant),
 *  - un compte par profil (12 profils + service des manifestations), chacun avec son matricule unique et son
 *    mot de passe aléatoire, listés dans seed-accounts.local.json (jamais dans l'interface).
 * Le script vide les tables puis recrée l'ensemble : il refuse de s'exécuter sur une base qui contient déjà
 * des comptes, sauf SEED_ALLOW_RESET=true (ne jamais le faire sur une base de production).
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import PDFDocument from 'pdfkit'
import crypto from 'node:crypto'
import { ACCOUNT_ROLE_LABEL, hashPassword } from '../src/common/auth.js'
import { randomMatricule } from '../src/common/matricule.js'
import { anonymizePdf } from '../src/common/pdf.js'
import { prisma } from '../src/common/prisma.js'
import { saveFile } from '../src/common/storage.js'
import { config } from '../src/config.js'
import type { AccountRole, ParticipantCategory, RoleCode } from '../src/generated/prisma/client.js'
import { autoAssign } from '../src/modules/assignment.js'
import { DEFAULT_CRITERIA } from '../src/modules/events.js'
import { ensureDocuments } from '../src/modules/payments.js'
import { weightedScore } from '../src/modules/submissions.js'

/**
 * Mots de passe des comptes du jeu de données :
 * - par défaut, un mot de passe aléatoire DIFFÉRENT par compte, écrit dans `seed-accounts.local.json`
 *   (fichier local ignoré par Git, jamais affiché dans l'interface) ;
 * - SEED_PASSWORD=… impose un mot de passe commun (tests automatisés, répétition de la démo).
 */
const FIXED_PASSWORD = process.env.SEED_PASSWORD || null
const CREDENTIALS_FILE = path.resolve(process.env.SEED_CREDENTIALS_FILE ?? 'seed-accounts.local.json')
function newPassword() {
  if (FIXED_PASSWORD) return FIXED_PASSWORD
  // 10 caractères sans ambiguïté + 2 chiffres : respecte la politique (lettre + chiffre, 8 min.)
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ'
  const pick = (alphabet: string, n: number) => Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join('')
  return `${pick(letters, 4)}-${pick(letters, 4)}-${pick('23456789', 2)}`
}
const credentials: Array<{ ordre: number; profil: string; nom: string; identifiant: string; matricule: string; motDePasse: string }> = []
const d = (s: string) => new Date(`${s}T00:00:00Z`)
const daysFromNow = (n: number) => {
  const x = new Date()
  x.setUTCHours(0, 0, 0, 0)
  x.setUTCDate(x.getUTCDate() + n)
  return x
}
let rng = 42
const rand = () => ((rng = (rng * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
const code = (n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 31)]).join('')

async function reset() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`)
  // On vide le contenu sans supprimer le dossier lui-même (point de montage d'un volume Docker).
  const storageRoot = path.resolve(config.storageDir)
  await fs.mkdir(storageRoot, { recursive: true })
  for (const entry of await fs.readdir(storageRoot)) await fs.rm(path.join(storageRoot, entry), { recursive: true, force: true })
}

function manuscript(title: string, authors: string[], affiliation: string, abstract: string, anonymous = true): Promise<Buffer> {
  // Le PDF « d'auteur » contient volontairement le nom des auteurs dans ses MÉTADONNÉES
  // afin de démontrer leur suppression dans la copie servie aux évaluateurs.
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 60, info: { Title: title, Author: authors.join(', '), Subject: affiliation, Keywords: 'R6 démonstration' } })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.font('Helvetica-Bold').fontSize(16).text(title, { align: 'center' })
    doc.moveDown().font('Helvetica-Oblique').fontSize(10).text(anonymous ? 'Manuscrit anonymisé pour évaluation en double aveugle' : authors.join(', '), { align: 'center' })
    doc.moveDown(2).font('Helvetica-Bold').fontSize(11).text('Résumé')
    doc.font('Helvetica').fontSize(10.5).text(abstract, { align: 'justify' })
    for (const section of ['1. Introduction', '2. Travaux connexes', '3. Méthodologie', '4. Résultats expérimentaux', '5. Conclusion']) {
      doc.moveDown().font('Helvetica-Bold').fontSize(11).text(section)
      doc.font('Helvetica').fontSize(10).text(
        'Texte de démonstration généré pour la plateforme R6. Ce paragraphe illustre le contenu d’un article scientifique soumis à la manifestation ; il ne contient aucune information permettant d’identifier les auteurs.',
        { align: 'justify' },
      )
    }
    doc.end()
  })
}

/** Budget détaillé réaliste : répartition par poste dont la somme égale exactement le total demandé. */
function budgetSplit(total: number) {
  const parts: Array<[string, string, number]> = [
    ['Hébergement', 'Hébergement des conférenciers invités et membres externes', 0.3],
    ['Restauration', 'Pauses café et déjeuners', 0.25],
    ['Transport', 'Billets d’avion et navettes', 0.15],
    ['Honoraires et conférenciers', 'Conférences plénières', 0.1],
    ['Impression et communication', 'Affiches, programmes, badges et actes', 0.08],
    ['Logistique et matériel', 'Sonorisation, traduction et matériel', 0.12],
  ]
  const lines = parts.map(([category, label, r]) => ({ category, label, amount: Math.round((total * r) / 1000) * 1000 }))
  lines[lines.length - 1].amount += total - lines.reduce((a, l) => a + l.amount, 0)
  return lines
}

async function main() {
  // Garde-fou : le jeu de données VIDE toutes les tables. Jamais sur une base qui contient déjà des comptes
  // (base de production Neon par exemple), sauf demande explicite.
  const existing = await prisma.user.count()
  if (existing > 0 && process.env.SEED_ALLOW_RESET !== 'true') {
    console.error(`✗ La base contient déjà ${existing} compte(s). Le jeu de données effacerait toutes les tables.`)
    console.error('  Relancez avec SEED_ALLOW_RESET=true uniquement sur une base de développement ou de test.')
    process.exit(2)
  }
  console.log('→ Réinitialisation de la base…')
  await reset()

  // ───────── Référentiel ─────────
  const ubma = await prisma.institution.create({ data: { name: 'Université Badji Mokhtar – Annaba', acronym: 'UBMA', city: 'Annaba', isHost: true } })
  const guelma = await prisma.institution.create({ data: { name: 'Université 8 Mai 1945 – Guelma', acronym: 'UG', city: 'Guelma' } })
  const usthb = await prisma.institution.create({ data: { name: 'Université des Sciences et de la Technologie Houari Boumediene', acronym: 'USTHB', city: 'Alger' } })
  await prisma.institution.create({ data: { name: 'Université Frères Mentouri – Constantine 1', acronym: 'UFMC1', city: 'Constantine' } })
  const lyon = await prisma.institution.create({ data: { name: 'Université de Lyon', acronym: 'UdL', city: 'Lyon', country: 'France' } })
  const sfax = await prisma.institution.create({ data: { name: 'Université de Sfax', acronym: 'USF', city: 'Sfax', country: 'Tunisie' } })
  await prisma.institution.create({ data: { name: 'Centre de Recherche sur l’Information Scientifique et Technique', acronym: 'CERIST', city: 'Alger', kind: 'RESEARCH_CENTER' } })

  const fsi = await prisma.faculty.create({ data: { name: 'Faculté des Sciences de l’Ingéniorat', institutionId: ubma.id } })
  const fs_ = await prisma.faculty.create({ data: { name: 'Faculté des Sciences', institutionId: ubma.id } })
  // Facultés réelles de l'UBMA, organisatrices des manifestations publiées sur leurs sites (voir « Manifestations réelles » plus bas)
  const ftec = await prisma.faculty.create({ data: { name: 'Faculté de Technologie', institutionId: ubma.id } })
  const fsecg = await prisma.faculty.create({ data: { name: 'Faculté des Sciences Économiques, Commerciales et des Sciences de Gestion', institutionId: ubma.id } })
  const depEco = await prisma.department.create({ data: { name: 'Département des Sciences Économiques', facultyId: fsecg.id } })
  const depInfo = await prisma.department.create({ data: { name: 'Département d’Informatique', facultyId: fsi.id } })
  const depElec = await prisma.department.create({ data: { name: 'Département d’Électrotechnique', facultyId: fsi.id } })
  const depPhys = await prisma.department.create({ data: { name: 'Département de Physique', facultyId: fs_.id } })
  const depBio = await prisma.department.create({ data: { name: 'Département de Biologie', facultyId: fs_.id } })

  const lab = async (name: string, acronym: string, facultyId: string, departmentId: string, domain: string, members: number) =>
    prisma.laboratory.create({ data: { name, acronym, facultyId, departmentId, domain, membersCount: members } })
  const lri = await lab('Laboratoire de Recherche en Informatique', 'LRI', fsi.id, depInfo.id, 'Informatique & IA', 48)
  const lselm = await lab('Laboratoire des Systèmes Électromécaniques', 'LSELM', fsi.id, depElec.id, 'Énergies renouvelables', 36)
  const labged = await lab('Laboratoire de Gestion Électronique de Documents', 'LabGED', fsi.id, depInfo.id, 'Systèmes intelligents', 29)
  const lpr = await lab('Laboratoire de Physique des Rayonnements', 'LPR', fs_.id, depPhys.id, 'Physique', 31)
  await lab('Laboratoire de Biologie Végétale et Environnement', 'LBVE', fs_.id, depBio.id, 'Biologie & environnement', 27)
  const lrs = await lab('Laboratoire Réseaux et Systèmes', 'LRS', fsi.id, depInfo.id, 'Cybersécurité & réseaux', 33)

  // ───────── Utilisateurs ─────────
  type U = { persona?: string; email?: string; matricule?: string; account?: AccountRole; affiliation?: string; first: string; last: string; title?: string; position?: string; inst: string; fac?: string; dep?: string; lab?: string; roles: Array<{ role: RoleCode; facultyId?: string; departmentId?: string; laboratoryId?: string }>; expertise?: string[] }
  // Profil principal (lu en base à la connexion) déduit du rôle global le plus élevé, sauf indication contraire.
  const ROLE_TO_ACCOUNT: Array<[RoleCode, AccountRole]> = [
    ['ADMIN', 'ADMIN'],
    ['RECTORATE', 'RECTORAT_N3'],
    ['DEAN', 'DEAN_N2'],
    ['DEPARTMENT_HEAD', 'DEPARTMENT_N1'],
    ['LAB_DIRECTOR', 'LAB_DIRECTOR'],
    ['ORGANIZER', 'TEACHER'],
    ['ATS_AGENT', 'ATS'],
  ]
  /** Les 12 profils demandés, plus le service des manifestations : un compte dédié chacun. */
  const PERSONAS = ['Organisateur', 'Directeur de laboratoire', 'Chef de département', 'Doyen', 'Président du rectorat', 'Président scientifique', 'Évaluateur', 'Évaluatrice externe', 'Auteur externe', 'Étudiant', 'Agent ATS', 'Administrateur', 'Service des manifestations']
  const accountOf = (u: U): AccountRole => u.account ?? ROLE_TO_ACCOUNT.find(([r]) => u.roles.some((x) => x.role === r))?.[1] ?? 'EXTERNAL'
  const usedMatricules = new Set<string>()
  const freshMatricule = (role: AccountRole) => {
    let m = randomMatricule(role)
    while (usedMatricules.has(m)) m = randomMatricule(role)
    return m
  }
  const mk = async (u: U) => {
    const role = accountOf(u)
    const matricule = u.matricule ?? freshMatricule(role)
    usedMatricules.add(matricule)
    const password = newPassword()
    credentials.push({
      ordre: u.persona ? PERSONAS.indexOf(u.persona) : 99,
      profil: u.persona ?? ACCOUNT_ROLE_LABEL[role],
      nom: `${u.title ? `${u.title} ` : ''}${u.first} ${u.last}`,
      identifiant: role === 'STUDENT' ? matricule : u.email!,
      matricule,
      motDePasse: password,
    })
    return prisma.user.create({
      data: {
        role,
        matricule,
        affiliation: u.affiliation,
        email: u.email,
        passwordHash: await hashPassword(password),
        firstName: u.first,
        lastName: u.last,
        title: u.title,
        position: u.position,
        institutionId: u.inst,
        facultyId: u.fac,
        departmentId: u.dep,
        laboratoryId: u.lab,
        expertise: u.expertise ?? [],
        roles: { create: u.roles },
      },
    })
  }

  const organizer = await mk({ persona: 'Organisateur', email: 'a.bouzid@univ-annaba.dz', first: 'Amina', last: 'Bouzid', title: 'Dr.', position: 'Organisatrice — Maître de conférences', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: lri.id, roles: [{ role: 'ORGANIZER' }] })
  const labDirector = await mk({ persona: 'Directeur de laboratoire', email: 'n.farah@univ-annaba.dz', first: 'Nabil', last: 'Farah', title: 'Pr.', position: 'Directeur du LRI', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: lri.id, roles: [{ role: 'LAB_DIRECTOR', laboratoryId: lri.id }], expertise: ['Optimisation', 'Recherche opérationnelle'] })
  const deptHead = await mk({ persona: 'Chef de département', email: 'chef.info@univ-annaba.dz', first: 'Hocine', last: 'Djellab', title: 'Dr.', position: 'Chef du département d’Informatique', inst: ubma.id, fac: fsi.id, dep: depInfo.id, roles: [{ role: 'DEPARTMENT_HEAD', departmentId: depInfo.id }] })
  const dean = await mk({ persona: 'Doyen', email: 'doyen.fsi@univ-annaba.dz', first: 'Samir', last: 'Boukhalfa', title: 'Pr.', position: 'Doyen de la FSI', inst: ubma.id, fac: fsi.id, roles: [{ role: 'DEAN', facultyId: fsi.id }] })
  await mk({ email: 'doyen.fs@univ-annaba.dz', first: 'Fatima', last: 'Zerrouki', title: 'Pr.', position: 'Doyenne de la Faculté des Sciences', inst: ubma.id, fac: fs_.id, roles: [{ role: 'DEAN', facultyId: fs_.id }] })
  const rectorate = await mk({ persona: 'Président du rectorat', email: 'vrpg@univ-annaba.dz', first: 'Mohamed', last: 'Laouar', title: 'Pr.', position: 'Vice-Recteur PG & Recherche', inst: ubma.id, roles: [{ role: 'RECTORATE' }] })
  const ats = await mk({ persona: 'Agent ATS', email: 'n.belaid@univ-annaba.dz', first: 'Nesrine', last: 'Belaid', title: 'Mme', position: 'Agent ATS — Accueil', inst: ubma.id, roles: [{ role: 'ATS_AGENT' }] })
  // Service des manifestations : reçoit les propositions soumises, consultation seule (aucune décision)
  await mk({ persona: 'Service des manifestations', account: 'EVENTS_OFFICE', email: 'service.manifestations@univ-annaba.dz', first: 'Karim', last: 'Ouchene', title: 'M.', position: 'Service des manifestations scientifiques — Vice-Rectorat PG', inst: ubma.id, roles: [{ role: 'EVENTS_OFFICE' }] })
  await mk({ persona: 'Administrateur', email: 'admin@univ-annaba.dz', first: 'Admin', last: 'Plateforme', position: 'Administrateur', inst: ubma.id, roles: [{ role: 'ADMIN' }] })

  // Comité scientifique CIIA 2027 : 6 membres dont 2 externes (Lyon, Sfax)
  const president = await mk({ persona: 'Président scientifique', email: 'k.benmerzoug@univ-annaba.dz', first: 'Karima', last: 'Benmerzoug', title: 'Pr.', position: 'Professeure — LRI', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: lri.id, roles: [{ role: 'ORGANIZER' }], expertise: ['Apprentissage profond', 'TALN'] })
  const hamdi = await mk({ persona: 'Évaluateur', email: 'r.hamdi@univ-annaba.dz', first: 'Rachid', last: 'Hamdi', title: 'Dr.', position: 'Maître de conférences — LRS', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: lrs.id, roles: [{ role: 'ORGANIZER' }], expertise: ['Sécurité', 'Réseaux'] })
  const mansouri = await mk({ email: 'l.mansouri@univ-annaba.dz', first: 'Leila', last: 'Mansouri', title: 'Dr.', position: 'Maître de conférences — LabGED', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: labged.id, roles: [{ role: 'ORGANIZER' }], expertise: ['Vision par ordinateur'] })
  const laurent = await mk({ persona: 'Évaluatrice externe', email: 's.laurent@univ-lyon.fr', first: 'Sophie', last: 'Laurent', title: 'Dr.', position: 'Chercheuse — membre externe', inst: lyon.id, roles: [{ role: 'PARTICIPANT' }], expertise: ['IA explicable', 'Imagerie médicale'] })
  const chaouch = await mk({ email: 'a.chaouch@usf.tn', first: 'Ahmed', last: 'Chaouch', title: 'Pr.', position: 'Professeur — membre externe', inst: sfax.id, roles: [{ role: 'PARTICIPANT' }], expertise: ['Vision embarquée'] })

  // Auteurs externes (3 établissements au total : UBMA, Guelma, USTHB)
  const author = await mk({ persona: 'Auteur externe', email: 'w.mansouri@univ-guelma.dz', first: 'Walid', last: 'Mansouri', title: 'Dr.', position: 'Auteur — Université de Guelma', inst: guelma.id, roles: [{ role: 'PARTICIPANT' }] })
  const authorUsthb = await mk({ email: 'l.kechiche@usthb.dz', first: 'Lyes', last: 'Kechiche', title: 'Pr.', position: 'Auteur — USTHB', inst: usthb.id, roles: [{ role: 'PARTICIPANT' }] })
  // Étudiant de démonstration : connexion par matricule (année 2023 + 8 chiffres)
  const participant = await mk({ persona: 'Étudiant', account: 'STUDENT', matricule: '202300471826', email: 'y.merabet@univ-annaba.dz', first: 'Yacine', last: 'Merabet', title: 'M.', position: 'Doctorant — LRI', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: lri.id, roles: [{ role: 'PARTICIPANT' }] })
  await mk({ email: 'm.zeghdoudi@univ-annaba.dz', first: 'Mourad', last: 'Zeghdoudi', title: 'Pr.', position: 'Directeur du LSELM', inst: ubma.id, fac: fsi.id, dep: depElec.id, lab: lselm.id, roles: [{ role: 'LAB_DIRECTOR', laboratoryId: lselm.id }, { role: 'ORGANIZER' }] })
  const aouissi = await mk({ email: 'y.aouissi@univ-annaba.dz', first: 'Yasmina', last: 'Aouissi', title: 'Pr.', position: 'Directrice du LabGED', inst: ubma.id, fac: fsi.id, dep: depInfo.id, lab: labged.id, roles: [{ role: 'LAB_DIRECTOR', laboratoryId: labged.id }, { role: 'ORGANIZER' }] })
  const saidi = await mk({ email: 'd.saidi@univ-annaba.dz', first: 'Djamel', last: 'Saidi', title: 'Pr.', position: 'Directeur du LPR', inst: ubma.id, fac: fs_.id, dep: depPhys.id, lab: lpr.id, roles: [{ role: 'LAB_DIRECTOR', laboratoryId: lpr.id }, { role: 'ORGANIZER' }] })

  // Étudiants (matricule = année d'inscription + 8 chiffres ; e-mail facultatif)
  const studentFirst = ['Imane', 'Rayane', 'Nesrine', 'Ayoub', 'Yasmine', 'Islam', 'Maroua', 'Abdelkader', 'Khadidja', 'Walid', 'Sabrina', 'Mohamed', 'Feriel', 'Seif', 'Lamia', 'Haithem', 'Amel', 'Akram', 'Rym', 'Bachir']
  const studentLast = ['Bouaziz', 'Hamidi', 'Laib', 'Mekki', 'Boulahia', 'Chettibi', 'Djebbar', 'Ghanem', 'Kaci', 'Mebarki']
  const studentPlaces = [
    { fac: fsi.id, dep: depInfo.id, label: 'Département d’Informatique' },
    { fac: fsi.id, dep: depElec.id, label: 'Département d’Électrotechnique' },
    { fac: fs_.id, dep: depPhys.id, label: 'Département de Physique' },
    { fac: fs_.id, dep: depBio.id, label: 'Département de Biologie' },
  ]
  usedMatricules.add('202300471826')
  const studentUsers: Array<{ id: string; firstName: string; lastName: string; email: string | null; matricule: string | null }> = []
  for (let i = 0; i < studentFirst.length; i++) {
    let matricule = ''
    do matricule = `${2019 + Math.floor(rand() * 7)}${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`
    while (usedMatricules.has(matricule))
    usedMatricules.add(matricule)
    const place = studentPlaces[i % studentPlaces.length]
    const first = studentFirst[i]
    const last = studentLast[i % studentLast.length]
    const st = await mk({
      account: 'STUDENT',
      matricule,
      // Un étudiant sur deux a renseigné une adresse e-mail
      email: i % 2 === 0 ? `${first.toLowerCase()}.${last.toLowerCase()}@etu.univ-annaba.dz` : undefined,
      first,
      last,
      position: i % 3 === 0 ? 'Étudiant en master' : 'Étudiant en licence',
      inst: ubma.id,
      fac: place.fac,
      dep: place.dep,
      affiliation: place.label,
      roles: [{ role: 'PARTICIPANT' }],
    })
    studentUsers.push(st)
  }

  // ───────── Manifestations ─────────
  const defaultFees = { PRESENTER: 8000, LISTENER: 4000, STUDENT: 2000, STAFF: 3000 }
  type EvIn = Parameters<typeof prisma.event.create>[0]['data']
  async function event(data: Omit<EvIn, 'fees' | 'themes' | 'criteria'>, themes: string[], fees: Record<ParticipantCategory, number> = defaultFees, themesEn?: string[]) {
    return prisma.event.create({
      data: {
        ...data,
        themes: { create: themes.map((name, i) => ({ name, nameEn: themesEn?.[i], position: i })) },
        // Tarif négociable : ±10 % autour du tarif de base, par pas de 10 DA
        fees: {
          create: Object.entries(fees).map(([category, amount]) => ({
            category: category as ParticipantCategory,
            amount,
            minAmount: amount > 0 ? Math.floor((amount * 0.9) / 10) * 10 : null,
            maxAmount: amount > 0 ? Math.ceil((amount * 1.1) / 10) * 10 : null,
          })),
        },
        criteria: { create: DEFAULT_CRITERIA.map((c, i) => ({ ...c, position: i })) },
      } as EvIn,
      include: { themes: true },
    })
  }
  const hist = (eventId: string, rows: Array<[string, 'ORGANIZER' | 'N4_LAB' | 'N2_FACULTY' | 'N3_RECTORATE', 'CREATE' | 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES' | 'OPINION', string | null, string, string | null, string]>) =>
    prisma.eventValidation.createMany({
      data: rows.map(([date, level, action, from, to, comment, actorId]) => ({
        eventId,
        level,
        action,
        fromStatus: from as never,
        toStatus: to as never,
        comment,
        actorId,
        createdAt: new Date(`${date}T09:30:00Z`),
        ...(level === 'N3_RECTORATE' && action === 'APPROVE' ? { budgetCode: `BUD-${eventId.slice(-5).toUpperCase()}`, budgetAllocated: 0 } : {}),
      })),
    })

  /** Avis officiel du directeur de laboratoire : PDF signé conservé dans le stockage, distinct de la proposition. */
  const AVIS_TXT = { FAVORABLE: 'Avis favorable', RESERVE: 'Avis favorable avec réserves', DEFAVORABLE: 'Avis défavorable' } as const
  async function labAvis(ev: { id: string; title: string }, date: string, authorId: string, labName: string, opinion: keyof typeof AVIS_TXT, comment: string) {
    const author = await prisma.user.findUniqueOrThrow({ where: { id: authorId } })
    const pdf = await new Promise<Buffer>((resolve) => {
      const doc = new PDFDocument({ size: 'A4', margin: 60, info: { Title: `Avis — ${ev.title}`, Author: `${author.firstName} ${author.lastName}` } })
      const chunks: Buffer[] = []
      doc.on('data', (c: Buffer) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.font('Helvetica-Bold').fontSize(11).text('Université Badji Mokhtar — Annaba', { align: 'center' })
      doc.font('Helvetica').fontSize(10).text(labName, { align: 'center' })
      doc.moveDown(2).font('Helvetica-Bold').fontSize(15).text('Avis du directeur de laboratoire', { align: 'center' })
      doc.moveDown().font('Helvetica').fontSize(11).text(`Objet : proposition de manifestation scientifique « ${ev.title} ».`)
      doc.moveDown().font('Helvetica-Bold').text(`${AVIS_TXT[opinion]}.`)
      doc.font('Helvetica').text(comment, { align: 'justify' })
      doc.moveDown(2).text(`Annaba, le ${new Date(`${date}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}`, { align: 'right' })
      doc.text(`${author.title ?? ''} ${author.firstName} ${author.lastName}`.trim(), { align: 'right' })
      doc.end()
    })
    const file = await saveFile({ buffer: pdf, originalName: `avis-directeur-laboratoire-${ev.id.slice(-6)}.pdf`, mimeType: 'application/pdf', ownerId: authorId, folder: 'event-avis' })
    await prisma.eventAvis.create({ data: { eventId: ev.id, fileId: file.id, authorId, opinion, comment, createdAt: new Date(`${date}T10:00:00Z`) } })
  }
  const LRI_NAME = 'Laboratoire de Recherche en Informatique (LRI)'

  // E1 — Conférence internationale OUVERTE aux soumissions (données exigées par le CDC)
  const ciia = await event(
    {
      slug: 'ciia-2027',
      title: 'Conférence Internationale sur l’Intelligence Artificielle et ses Applications (CIIA 2027)',
      titleEn: 'International Conference on Artificial Intelligence and its Applications (CIIA 2027)',
      type: 'INTERNATIONAL_CONFERENCE',
      isInternational: true,
      description:
        'La CIIA 2027 réunit chercheurs, doctorants et industriels autour des avancées récentes en apprentissage automatique, traitement du langage naturel et vision par ordinateur, avec un accent particulier sur les applications au service du développement national : santé, agriculture et industrie.',
      descriptionEn:
        'CIIA 2027 brings together researchers, PhD students and industry around recent advances in machine learning, natural language processing and computer vision, with a focus on applications serving national development: health, agriculture and industry.',
      objectives: [
        'Favoriser les échanges entre chercheurs nationaux et internationaux en IA.',
        'Valoriser les travaux des doctorants de l’Université Badji Mokhtar.',
        'Créer des passerelles entre la recherche académique et le secteur socio-économique.',
      ],
      startDate: d('2027-03-15'),
      endDate: d('2027-03-17'),
      location: 'Auditorium Mohamed Seddik Benyahia, Campus Sidi Amar, Annaba',
      cover: '/images/event-ia.jpg',
      contactEmail: 'ciia2027@univ-annaba.dz',
      organizerId: organizer.id,
      responsibleName: 'Pr. Karima Benmerzoug',
      facultyId: fsi.id,
      departmentId: depInfo.id,
      laboratoryId: lri.id,
      budgetRequested: 2400000,
      budgetLines: budgetSplit(2400000),
      budgetAllocated: 2200000,
      budgetCode: 'BUD-2027-CIIA01',
      resourcesNote: 'Auditorium réservé, 2 salles de sessions parallèles, appui logistique du service des relations extérieures.',
      status: 'APPROVED',
      publishedAt: new Date('2026-10-01T10:00:00Z'),
      organizingCommittee: ['Dr. Amina Bouzid – Coordinatrice', 'Dr. Rachid Hamdi', 'M. Yacine Merabet (doctorant)', 'Mme Nesrine Belaid (ATS)'],
      program: [
        { day: 'Jour 1 – 15 mars', time: '09:00', title: 'Cérémonie d’ouverture', speaker: 'Recteur de l’UBMA' },
        { day: 'Jour 1 – 15 mars', time: '10:00', title: 'Conférence plénière : Les grands modèles de langage et la langue arabe', speaker: 'Pr. Lyes Kechiche' },
        { day: 'Jour 1 – 15 mars', time: '14:00', title: 'Sessions parallèles A & B' },
        { day: 'Jour 2 – 16 mars', time: '09:30', title: 'Plénière : IA explicable en imagerie médicale', speaker: 'Dr. Sophie Laurent' },
        { day: 'Jour 2 – 16 mars', time: '14:00', title: 'Session posters et démonstrations' },
        { day: 'Jour 3 – 17 mars', time: '10:00', title: 'Table ronde : IA et industrie algérienne' },
        { day: 'Jour 3 – 17 mars', time: '15:00', title: 'Remise des prix et clôture' },
      ],
      speakers: [
        { name: 'Pr. Lyes Kechiche', affiliation: 'USTHB, Alger', topic: 'Modèles de langage pour l’arabe' },
        { name: 'Dr. Sophie Laurent', affiliation: 'Université de Lyon', topic: 'IA explicable en santé' },
        { name: 'Pr. Ahmed Chaouch', affiliation: 'Université de Sfax', topic: 'Vision embarquée' },
      ],
      cfpPublished: true,
      submissionOpenAt: d('2026-10-01'),
      submissionDeadline: d('2027-01-10'),
      reviewDeadline: d('2027-01-31'),
      notificationDate: d('2027-02-05'),
      registrationDeadline: d('2027-03-01'),
      submissionInstructions:
        'Articles de 6 à 8 pages au format PDF (gabarit IEEE). Le manuscrit doit être ANONYME : aucun nom d’auteur, aucune affiliation ni remerciement identifiant. Les métadonnées du fichier sont supprimées automatiquement avant transmission aux évaluateurs.',
    },
    ['Apprentissage profond', 'Traitement automatique de la langue arabe', 'Vision par ordinateur', 'IA pour la santé'],
    { PRESENTER: 12000, LISTENER: 5000, STUDENT: 2500, STAFF: 4000 },
    ['Deep learning', 'Arabic natural language processing', 'Computer vision', 'AI for health'],
  )
  await hist(ciia.id, [
    ['2026-09-02', 'ORGANIZER', 'CREATE', null, 'DRAFT', 'Création du dossier.', organizer.id],
    ['2026-09-02', 'ORGANIZER', 'SUBMIT', 'DRAFT', 'PENDING_LAB_OPINION', 'Proposition soumise : transmise au directeur du laboratoire pour avis.', organizer.id],
    ['2026-09-08', 'N4_LAB', 'OPINION', 'PENDING_LAB_OPINION', 'PENDING_N2', 'Avis favorable (document « avis-directeur-laboratoire.pdf ») — Conférence au cœur des axes du laboratoire. Dossier transmis au doyen.', labDirector.id],
    ['2026-09-18', 'N2_FACULTY', 'APPROVE', 'PENDING_N2', 'PENDING_N3', 'Avis favorable du conseil scientifique de la faculté. Auditorium et salles disponibles.', dean.id],
    ['2026-10-01', 'N3_RECTORATE', 'APPROVE', 'PENDING_N3', 'APPROVED', 'Manifestation inscrite au programme 2026-2027. Budget alloué : 2 200 000 DA.', rectorate.id],
  ])
  await labAvis(ciia, '2026-09-08', labDirector.id, LRI_NAME, 'FAVORABLE', 'Conférence au cœur des axes du laboratoire ; les équipes d’apprentissage automatique et de TALN assureront l’organisation scientifique.')
  await prisma.eventValidation.updateMany({ where: { eventId: ciia.id, level: 'N3_RECTORATE' }, data: { budgetCode: 'BUD-2027-CIIA01', budgetAllocated: 2200000 } })

  const committee: Array<[string, 'PRESIDENT' | 'MEMBER', boolean]> = [
    [president.id, 'PRESIDENT', false],
    [labDirector.id, 'MEMBER', false],
    [hamdi.id, 'MEMBER', false],
    [mansouri.id, 'MEMBER', false],
    [laurent.id, 'MEMBER', true],
    [chaouch.id, 'MEMBER', true],
  ]
  for (const [userId, role, isExternal] of committee) {
    await prisma.committeeMember.create({ data: { eventId: ciia.id, userId, role, isExternal, isEvaluator: role === 'MEMBER' } })
  }

  // E2 — Journée d'étude JSI'26 (CfP clos, communications acceptées → actes M7)
  const jsi = await event(
    {
      slug: 'jsi-2026',
      title: 'Journées Scientifiques de l’Informatique (JSI’26)',
      type: 'STUDY_DAY',
      description: 'Deux journées dédiées aux travaux des doctorants et jeunes chercheurs en informatique : présentations orales, sessions posters et ateliers méthodologiques sur la rédaction scientifique.',
      objectives: ['Offrir une tribune aux doctorants.', 'Renforcer la culture de la publication scientifique.', 'Encourager les collaborations inter-laboratoires.'],
      startDate: d('2026-12-16'),
      endDate: d('2026-12-17'),
      location: 'Bloc des conférences, Département d’Informatique, Sidi Amar',
      cover: '/images/event-informatique.jpg',
      contactEmail: 'jsi@univ-annaba.dz',
      organizerId: organizer.id,
      responsibleName: 'Dr. Amina Bouzid',
      facultyId: fsi.id,
      departmentId: depInfo.id,
      laboratoryId: lri.id,
      budgetRequested: 650000,
      budgetLines: budgetSplit(650000),
      budgetAllocated: 600000,
      budgetCode: 'BUD-2026-JSI026',
      status: 'APPROVED',
      publishedAt: new Date('2026-07-25T10:00:00Z'),
      organizingCommittee: ['Dr. Leila Mansouri', 'M. Islem Ghanem (doctorant)'],
      program: [
        { day: 'Jour 1 – 16 déc.', time: '09:00', title: 'Ouverture et conférence invitée', speaker: 'Pr. Nabil Farah' },
        { day: 'Jour 1 – 16 déc.', time: '11:00', title: 'Sessions doctorants' },
        { day: 'Jour 2 – 17 déc.', time: '09:30', title: 'Atelier : rédiger un article indexé' },
        { day: 'Jour 2 – 17 déc.', time: '14:00', title: 'Session posters et clôture' },
      ],
      speakers: [{ name: 'Pr. Nabil Farah', affiliation: 'UBMA', topic: 'Optimisation combinatoire' }],
      cfpPublished: true,
      submissionOpenAt: d('2026-08-01'),
      submissionDeadline: d('2026-11-15'),
      reviewDeadline: d('2026-11-25'),
      notificationDate: d('2026-11-30'),
      registrationDeadline: d('2026-12-10'),
      submissionInstructions: 'Résumés étendus de 4 pages (PDF anonymisé).',
    },
    ['Génie logiciel', 'Bases de données', 'Réseaux', 'Recherche opérationnelle'],
  )
  await hist(jsi.id, [
    ['2026-07-01', 'ORGANIZER', 'SUBMIT', 'DRAFT', 'PENDING_LAB_OPINION', 'Proposition soumise : transmise au directeur du laboratoire pour avis.', organizer.id],
    ['2026-07-05', 'N4_LAB', 'OPINION', 'PENDING_LAB_OPINION', 'PENDING_N2', 'Avis favorable (document « avis-directeur-laboratoire.pdf »). Dossier transmis au doyen.', labDirector.id],
    ['2026-07-12', 'N2_FACULTY', 'APPROVE', 'PENDING_N2', 'PENDING_N3', 'Demande acceptée.', dean.id],
    ['2026-07-25', 'N3_RECTORATE', 'APPROVE', 'PENDING_N3', 'APPROVED', 'Inscrite au programme.', rectorate.id],
  ])
  await labAvis(jsi, '2026-07-05', labDirector.id, LRI_NAME, 'FAVORABLE', 'Journée utile à la visibilité des doctorants du laboratoire ; salles et encadrement disponibles.')
  for (const [userId, role, isExternal] of [[labDirector.id, 'PRESIDENT', false], [hamdi.id, 'MEMBER', false], [laurent.id, 'MEMBER', true], [chaouch.id, 'MEMBER', true]] as const) {
    await prisma.committeeMember.create({ data: { eventId: jsi.id, userId, role, isExternal, isEvaluator: role === 'MEMBER' } })
  }

  // E3 — Séminaire en attente de la validation finale du Rectorat
  const snenr = await event(
    {
      slug: 'snenr-2027',
      title: 'Séminaire National sur les Énergies Renouvelables et la Transition Énergétique',
      type: 'SEMINAR',
      description: 'Ce séminaire national fait le point sur les technologies solaires, éoliennes et l’hydrogène vert, en lien avec le programme national de développement des énergies renouvelables.',
      objectives: ['Présenter l’état de l’art des filières renouvelables en Algérie.', 'Identifier les verrous technologiques.', 'Proposer des recommandations aux décideurs.'],
      startDate: d('2027-04-20'),
      endDate: d('2027-04-21'),
      location: 'Salle des conférences, Faculté des Sciences de l’Ingéniorat',
      cover: '/images/event-energie.jpg',
      contactEmail: 'snenr@univ-annaba.dz',
      organizerId: (await prisma.user.findUniqueOrThrow({ where: { email: 'm.zeghdoudi@univ-annaba.dz' } })).id,
      responsibleName: 'Pr. Mourad Zeghdoudi',
      facultyId: fsi.id,
      departmentId: depElec.id,
      laboratoryId: lselm.id,
      budgetRequested: 980000,
      budgetLines: budgetSplit(980000),
      resourcesNote: 'Salle des conférences de la FSI disponible ; prise en charge de 3 conférenciers invités.',
      status: 'PENDING_N3',
      submissionDeadline: d('2027-02-15'),
      organizingCommittee: ['Dr. Selma Kaddour', 'M. Walid Bensalem'],
      speakers: [{ name: 'Pr. Hassina Ladjouzi', affiliation: 'CDER, Alger', topic: 'Hydrogène vert' }],
      program: [{ day: 'Jour 1 – 20 avril', time: '09:00', title: 'Ouverture officielle' }],
    },
    ['Photovoltaïque', 'Éolien', 'Hydrogène vert', 'Stockage de l’énergie', 'Efficacité énergétique'],
  )
  const zeg = (await prisma.user.findUniqueOrThrow({ where: { email: 'm.zeghdoudi@univ-annaba.dz' } })).id
  await hist(snenr.id, [
    ['2026-10-20', 'N4_LAB', 'SUBMIT', 'DRAFT', 'PENDING_N2', 'Proposition soumise : transmise au doyen pour décision.', zeg],
    ['2026-11-04', 'N2_FACULTY', 'APPROVE', 'PENDING_N2', 'PENDING_N3', 'Dossier complet, avis favorable. Ressources : salle des conférences.', dean.id],
  ])
  await prisma.eventValidation.updateMany({ where: { eventId: snenr.id, level: 'N2_FACULTY' }, data: { relevance: 4, resourcesNote: 'Salle des conférences de la FSI ; 3 conférenciers invités.' } })

  // E4 — Workshop en attente de la décision du doyen
  const wcyber = await event(
    {
      slug: 'wcyber-2027',
      title: 'Workshop sur la Cybersécurité des Systèmes d’Information',
      type: 'WORKSHOP',
      description: 'Workshop pratique consacré à la sécurité des infrastructures numériques des administrations et entreprises : tests d’intrusion, réponse aux incidents et cryptographie appliquée.',
      objectives: ['Former aux bonnes pratiques de sécurité.', 'Sensibiliser aux menaces actuelles.'],
      startDate: d('2027-02-08'),
      endDate: d('2027-02-09'),
      location: 'Salle machines 3, Département d’Informatique',
      cover: '/images/event-cyber.jpg',
      contactEmail: 'cyber@univ-annaba.dz',
      organizerId: hamdi.id,
      responsibleName: 'Dr. Rachid Hamdi',
      facultyId: fsi.id,
      departmentId: depInfo.id,
      laboratoryId: lrs.id,
      budgetRequested: 420000,
      budgetLines: budgetSplit(420000),
      status: 'PENDING_N2',
      submissionDeadline: d('2026-12-20'),
      organizingCommittee: ['M. Islem Ghanem'],
    },
    ['Tests d’intrusion', 'Cryptographie', 'Sécurité des réseaux', 'Forensique numérique'],
  )
  await hist(wcyber.id, [['2026-11-25', 'ORGANIZER', 'SUBMIT', 'DRAFT', 'PENDING_N2', 'Proposition soumise : transmise au doyen pour décision.', hamdi.id]])

  // E5 — Journée d'étude renvoyée pour corrections
  const jesi = await event(
    {
      slug: 'jesi-2027',
      title: 'Journée d’Étude sur les Systèmes Intelligents et la Robotique',
      type: 'STUDY_DAY',
      description: 'Une journée consacrée aux systèmes embarqués intelligents, à la robotique collaborative et à l’Internet des objets appliqué à l’industrie 4.0.',
      objectives: ['Présenter les projets PRFU du laboratoire.', 'Échanger avec les partenaires industriels de la région d’Annaba.'],
      startDate: d('2027-05-12'),
      endDate: d('2027-05-12'),
      location: 'Amphithéâtre A, Campus Sidi Amar',
      cover: '/images/event-systemes.jpg',
      contactEmail: 'jesi@univ-annaba.dz',
      organizerId: aouissi.id,
      responsibleName: 'Pr. Yasmina Aouissi',
      facultyId: fsi.id,
      departmentId: depInfo.id,
      laboratoryId: labged.id,
      budgetRequested: 300000,
      budgetLines: budgetSplit(300000),
      status: 'CHANGES_REQUESTED',
      submissionDeadline: d('2027-03-30'),
    },
    ['Robotique', 'Systèmes embarqués', 'IoT industriel'],
  )
  await hist(jesi.id, [
    ['2026-11-02', 'N4_LAB', 'SUBMIT', 'DRAFT', 'PENDING_N2', 'Proposition soumise : transmise au doyen pour décision.', aouissi.id],
    ['2026-11-12', 'N2_FACULTY', 'REQUEST_CHANGES', 'PENDING_N2', 'CHANGES_REQUESTED', 'Merci de compléter le budget prévisionnel et la liste du comité d’organisation.', dean.id],
  ])

  // E6 — Brouillon
  const symp = await event(
    {
      slug: 'symp-physique-2027',
      title: 'Symposium Maghrébin de Physique des Matériaux',
      type: 'SYMPOSIUM',
      description: 'Symposium réunissant les physiciens du Maghreb autour des matériaux fonctionnels et des couches minces, en présence de spécialistes tunisiens et marocains.',
      objectives: ['Renforcer la coopération maghrébine.'],
      startDate: d('2027-06-08'),
      endDate: d('2027-06-10'),
      location: 'Hôtel Sheraton, Annaba',
      cover: '/images/hero-conference.jpg',
      contactEmail: 'smpm@univ-annaba.dz',
      organizerId: saidi.id,
      responsibleName: 'Pr. Djamel Saidi',
      facultyId: fs_.id,
      departmentId: depPhys.id,
      laboratoryId: lpr.id,
      budgetRequested: 3100000,
      budgetLines: budgetSplit(3100000),
      status: 'DRAFT',
      submissionDeadline: d('2027-03-01'),
    },
    ['Couches minces', 'Matériaux fonctionnels', 'Nanomatériaux'],
  )
  await hist(symp.id, [['2026-11-28', 'N4_LAB', 'CREATE', null, 'DRAFT', 'Création du dossier.', saidi.id]])

  // E7 — Refusée par le Rectorat (motif)
  const hack = await event(
    {
      slug: 'hackathon-ubma-2026',
      title: 'Hackathon UBMA Innovation 2026',
      type: 'COMPETITION',
      description: 'Compétition de 48 heures où les équipes d’étudiants conçoivent des solutions numériques aux défis de la ville d’Annaba.',
      objectives: ['Stimuler l’esprit entrepreneurial.', 'Accompagner les projets vers l’incubateur universitaire.'],
      startDate: d('2026-12-26'),
      endDate: d('2026-12-28'),
      location: 'Incubateur universitaire, Sidi Amar',
      cover: '/images/event-informatique.jpg',
      contactEmail: 'hackathon@univ-annaba.dz',
      organizerId: organizer.id,
      responsibleName: 'Dr. Leila Mansouri',
      facultyId: fsi.id,
      departmentId: depInfo.id,
      laboratoryId: lri.id,
      budgetRequested: 800000,
      budgetLines: budgetSplit(800000),
      status: 'REJECTED',
    },
    ['Ville intelligente', 'Santé numérique', 'Environnement'],
  )
  await hist(hack.id, [
    ['2026-10-05', 'ORGANIZER', 'SUBMIT', 'DRAFT', 'PENDING_LAB_OPINION', 'Proposition soumise : transmise au directeur du laboratoire pour avis.', organizer.id],
    ['2026-10-09', 'N4_LAB', 'OPINION', 'PENDING_LAB_OPINION', 'PENDING_N2', 'Avis favorable avec réserves (document « avis-directeur-laboratoire.pdf ») — Vérifier le calendrier universitaire avant la date retenue. Dossier transmis au doyen.', labDirector.id],
    ['2026-10-15', 'N2_FACULTY', 'APPROVE', 'PENDING_N2', 'PENDING_N3', 'Demande acceptée.', dean.id],
    ['2026-10-28', 'N3_RECTORATE', 'REJECT', 'PENDING_N3', 'REJECTED', 'Chevauchement avec la période des examens du premier semestre. Merci de reprogrammer.', rectorate.id],
  ])
  await labAvis(hack, '2026-10-09', labDirector.id, LRI_NAME, 'RESERVE', 'Projet pertinent pour les étudiants ; vérifier le calendrier universitaire avant la date retenue.')

  // E7 bis — Proposition soumise par l'organisatrice, en attente de l'avis du directeur du LRI
  const jeiac = await event(
    {
      slug: 'jeiac-2027',
      title: 'Journée d’Étude sur l’Intelligence Artificielle de Confiance',
      type: 'STUDY_DAY',
      description: 'Journée d’étude consacrée à l’explicabilité, à l’équité et à la robustesse des systèmes d’intelligence artificielle, avec des retours d’expérience de projets du laboratoire.',
      objectives: ['Présenter les travaux du LRI sur l’IA explicable.', 'Sensibiliser les doctorants aux enjeux éthiques de l’IA.'],
      startDate: d('2027-04-20'),
      endDate: d('2027-04-20'),
      location: 'Salle de conférences, Faculté des Sciences de l’Ingéniorat',
      cover: '/images/event-ia.jpg',
      contactEmail: 'jeiac@univ-annaba.dz',
      organizerId: organizer.id,
      responsibleName: 'Dr. Amina Bouzid',
      facultyId: fsi.id,
      departmentId: depInfo.id,
      laboratoryId: lri.id,
      budgetRequested: 180000,
      budgetLines: budgetSplit(180000),
      status: 'PENDING_LAB_OPINION',
      submittedAt: new Date('2026-11-30T09:30:00Z'),
      submissionDeadline: d('2027-03-01'),
    },
    ['IA explicable', 'Équité algorithmique', 'Robustesse'],
  )
  await hist(jeiac.id, [
    ['2026-11-30', 'ORGANIZER', 'CREATE', null, 'DRAFT', 'Création du dossier.', organizer.id],
    ['2026-11-30', 'ORGANIZER', 'SUBMIT', 'DRAFT', 'PENDING_LAB_OPINION', 'Proposition soumise : transmise au directeur du laboratoire pour avis.', organizer.id],
  ])

  // E8 — Séminaire passé (présences + attestations délivrées → vérification publique)
  const past = await event(
    {
      slug: 'sem-rayonnements-2026',
      title: 'Séminaire sur la Physique des Rayonnements et ses Applications Médicales',
      type: 'SEMINAR',
      description: 'Séminaire consacré à la dosimétrie, à la radioprotection et aux applications médicales des rayonnements ionisants, en partenariat avec le CHU d’Annaba.',
      objectives: ['Diffuser les bonnes pratiques de radioprotection.', 'Présenter les travaux du LPR.'],
      startDate: daysFromNow(-20),
      endDate: daysFromNow(-19),
      location: 'Amphithéâtre de la Faculté des Sciences, Sidi Amar',
      cover: '/images/campus-annaba.jpg',
      contactEmail: 'lpr@univ-annaba.dz',
      organizerId: saidi.id,
      responsibleName: 'Pr. Djamel Saidi',
      facultyId: fs_.id,
      departmentId: depPhys.id,
      laboratoryId: lpr.id,
      budgetRequested: 250000,
      budgetLines: budgetSplit(250000),
      budgetAllocated: 250000,
      budgetCode: 'BUD-2026-LPR007',
      status: 'APPROVED',
      publishedAt: daysFromNow(-90),
    },
    ['Dosimétrie', 'Radioprotection', 'Imagerie médicale'],
    { PRESENTER: 3000, LISTENER: 1500, STUDENT: 0, STAFF: 1000 },
  )
  await hist(past.id, [
    [daysFromNow(-100).toISOString().slice(0, 10), 'N4_LAB', 'SUBMIT', 'DRAFT', 'PENDING_N2', 'Dossier transmis.', saidi.id],
    [daysFromNow(-95).toISOString().slice(0, 10), 'N2_FACULTY', 'APPROVE', 'PENDING_N2', 'PENDING_N3', 'Avis favorable.', (await prisma.user.findUniqueOrThrow({ where: { email: 'doyen.fs@univ-annaba.dz' } })).id],
    [daysFromNow(-90).toISOString().slice(0, 10), 'N3_RECTORATE', 'APPROVE', 'PENDING_N3', 'APPROVED', 'Validée.', rectorate.id],
  ])

  // ───────── Manifestations réelles de l'UBMA (2026) ─────────
  // Reprises des pages officielles (sources citées dans chaque description). Aucune inscription,
  // aucun paiement ni aucune validation n'est inventé pour elles : budget non communiqué (0), pas d'historique.
  const cellule = await mk({ email: 'manifestations@univ-annaba.dz', first: 'Cellule', last: 'Manifestations scientifiques', position: 'Publication des manifestations de l’université', inst: ubma.id, roles: [{ role: 'ORGANIZER' }] })
  const real = (data: Record<string, unknown> & { startDate: Date }, themes: string[], themesEn?: string[]) =>
    event({ organizerId: cellule.id, budgetRequested: 0, status: 'APPROVED', publishedAt: new Date(data.startDate.getTime() - 60 * 86400_000), ...data } as never, themes, { PRESENTER: 0, LISTENER: 0, STUDENT: 0, STAFF: 0 }, themesEn)
  await real(
    {
      slug: 'iacdd-2026',
      title: 'Séminaire national « L’IA au service de la construction et du développement durable » (IACDD 2026)',
      titleEn: 'National Seminar on AI in the Service of Construction and Sustainable Development (IACDD 2026)',
      type: 'SEMINAR',
      description:
        'Séminaire national réunissant chercheurs, experts et praticiens de toute l’Algérie pour montrer comment l’intelligence artificielle améliore la conception, la gestion et le suivi des projets de construction, au service de bâtiments plus performants, d’infrastructures plus résilientes et d’une construction bas carbone. Participation gratuite : les frais sont pris en charge par les organisateurs. Articles de 4 pages exactement (gabarit de la conférence). Source : https://sites.google.com/view/iacdd2026-annaba',
      descriptionEn:
        'National seminar gathering experts, researchers and practitioners from across Algeria on how AI can improve the design, management and monitoring of construction projects. Participation is free of charge. Source: https://sites.google.com/view/iacdd2026-annaba',
      objectives: [
        'Montrer l’apport de l’IA à la conception, à la gestion et au suivi des projets de construction.',
        'Favoriser des bâtiments plus performants, des infrastructures plus résilientes et une empreinte carbone réduite.',
        'Construire des partenariats et une feuille de route pour l’adoption de l’IA dans la construction en Algérie.',
      ],
      startDate: d('2026-04-27'),
      endDate: d('2026-04-28'),
      location: 'Université Badji Mokhtar – Annaba, campus de Sidi Amar',
      cover: '/images/event-systemes.jpg',
      contactEmail: 'iacdd2026@univ-annaba.dz',
      responsibleName: 'Pr. Badreddine Sbartai (président de la conférence)',
      facultyId: ftec.id,
      laboratoryOther: 'Faculté de Technologie — équipe géotechnique du LMGE',
      cfpPublished: true,
      submissionOpenAt: d('2026-02-10'),
      submissionDeadline: d('2026-03-15'),
      notificationDate: d('2026-03-15'),
      submissionInstructions: 'Articles complets de 4 pages exactement, au gabarit de la conférence.',
    },
    ['Méthodes et technologies de construction durable', 'Géotechnique', 'Bâtiments performants et bas carbone', 'Construction métallique et structures mixtes'],
    ['Sustainable construction methods and technology', 'Geotechnical engineering', 'High-performance and low-carbon buildings', 'Steel construction and mixed structures'],
  )
  await real(
    {
      slug: 'annaba-innovation-days-2026',
      title: 'Annaba Innovation Days — 3e édition',
      titleEn: 'Annaba Innovation Days — 3rd edition',
      type: 'COMPETITION',
      description:
        'Concours du meilleur projet innovant en robotique et systèmes intelligents, ouvert aux étudiants en ingénierie et technologie des établissements algériens et des universités tunisiennes frontalières (accord 5+5). Formations préalables en CAO, impression 3D, systèmes embarqués et robotique ; évaluation scientifique et potentiel commercial (produit ou startup). Les trois premiers projets sont primés. Source : affiche officielle relayée par l’Université de Souk Ahras (https://univ-soukahras.dz/en/faculte/st/a/124887).',
      objectives: ['Récompenser le meilleur projet innovant en robotique et systèmes intelligents.', 'Encourager la transformation des projets étudiants en produits ou en startups.'],
      startDate: d('2026-05-18'),
      endDate: d('2026-05-19'),
      location: 'Université Badji Mokhtar – Annaba, Faculté de Technologie',
      cover: '/images/event-informatique.jpg',
      contactEmail: 'annaba.innovdays@gmail.com',
      responsibleName: 'Pr. Samir Benmoussa, doyen de la Faculté de Technologie (coordinateur du concours)',
      facultyId: ftec.id,
    },
    ['Robotique', 'Intelligence artificielle', 'Systèmes embarqués'],
    ['Robotics', 'Artificial intelligence', 'Embedded systems'],
  )
  await real(
    {
      slug: 'hackathon-technologie-dd-2026',
      title: 'Hackathon « Technologie et développement durable »',
      titleEn: 'Hackathon on Technology and Sustainable Development',
      type: 'COMPETITION',
      description:
        'Hackathon national organisé par l’Université Badji Mokhtar – Annaba et ouvert aux universités tunisiennes frontalières dans le cadre de l’accord 5+5. Source : https://univ-soukahras.dz/en/faculte/st/a/124887 (le programme détaillé n’a pas pu être consulté).',
      startDate: d('2026-06-23'),
      endDate: d('2026-06-25'),
      location: 'Université Badji Mokhtar – Annaba',
      cover: '/images/hero-conference.jpg',
      contactEmail: 'contact@univ-annaba.dz',
      responsibleName: 'Université Badji Mokhtar – Annaba',
      facultyId: ftec.id,
    },
    ['Technologie', 'Développement durable'],
    ['Technology', 'Sustainable development'],
  )
  await real(
    {
      slug: 'forum-energies-renouvelables-2026',
      title: 'Forum scientifique national : les énergies renouvelables, levier de la sécurité énergétique à l’ère de l’intelligence artificielle',
      titleEn: 'National Scientific Forum on Renewable Energies as a Key Element for Achieving Energy Security in the Era of Artificial Intelligence',
      type: 'NATIONAL_CONFERENCE',
      description:
        'Forum national de la Faculté des Sciences Économiques, Commerciales et des Sciences de Gestion consacré au rôle des énergies renouvelables dans la sécurité énergétique de l’Algérie et à l’apport de l’intelligence artificielle. Communications en arabe, anglais ou français. Source : https://facsceg.univ-annaba.dz/the-national-scientific-forum-on-renewable-energies-as-a-key-element-for-achieving-energy-security-in-the-era-of-artificial-intelligence-a-glimpse-of-the-event/',
      startDate: d('2026-09-26'),
      endDate: d('2026-09-26'),
      location: 'Université Badji Mokhtar – Annaba, Faculté des Sciences Économiques, Commerciales et des Sciences de Gestion',
      cover: '/images/event-energie.jpg',
      contactEmail: 'energyr374@gmail.com',
      responsibleName: 'Département des Sciences Économiques — Faculté SECG',
      facultyId: fsecg.id,
      departmentId: depEco.id,
      cfpPublished: true,
      submissionDeadline: d('2026-07-20'),
      notificationDate: d('2026-09-10'),
    },
    [
      'Fondements théoriques de la sécurité énergétique, de la transition énergétique et des énergies renouvelables',
      'Les énergies renouvelables en Algérie : réalité, perspectives et défis',
      'Le rôle des énergies renouvelables dans la sécurité énergétique',
      'Applications de l’intelligence artificielle aux énergies renouvelables',
      'Expériences pionnières de transition vers les énergies renouvelables',
    ],
  )

  // ───────── Soumissions CIIA 2027 : 12 communications, 3 établissements ─────────
  console.log('→ Soumissions et affectation automatique…')
  const theme = (name: string) => ciia.themes.find((t) => t.name === name)!.id
  const papers: Array<{ title: string; theme: string; kw: string[]; submitter: string; authors: Array<[string, string, string, string | null]> }> = [
    { title: 'Un modèle Transformer léger pour la reconnaissance d’entités nommées en dialecte algérien', theme: 'Traitement automatique de la langue arabe', kw: ['NER', 'Darija', 'Transformer', 'Distillation'], submitter: participant.id, authors: [['Yacine Merabet', 'y.merabet@univ-annaba.dz', 'LRI, Université Badji Mokhtar – Annaba', ubma.id], ['Imane Khelifi', 'i.khelifi@univ-annaba.dz', 'LRI, Université Badji Mokhtar – Annaba', ubma.id]] },
    { title: 'Détection précoce de la rétinopathie diabétique par apprentissage profond explicable', theme: 'IA pour la santé', kw: ['Imagerie médicale', 'CNN', 'Explicabilité', 'Grad-CAM'], submitter: participant.id, authors: [['Sara Hadjadj', 's.hadjadj@univ-annaba.dz', 'LabGED, Université Badji Mokhtar – Annaba', ubma.id], ['Yacine Merabet', 'y.merabet@univ-annaba.dz', 'LRI, Université Badji Mokhtar – Annaba', ubma.id]] },
    { title: 'Segmentation sémantique d’images satellitaires pour le suivi des zones humides du lac Fetzara', theme: 'Vision par ordinateur', kw: ['Télédétection', 'U-Net', 'Environnement', 'Sentinel-2'], submitter: participant.id, authors: [['Yacine Merabet', 'y.merabet@univ-annaba.dz', 'LBVE, Université Badji Mokhtar – Annaba', ubma.id]] },
    { title: 'Apprentissage fédéré pour la classification de radiographies thoraciques entre hôpitaux', theme: 'IA pour la santé', kw: ['Apprentissage fédéré', 'Radiographie', 'Confidentialité'], submitter: participant.id, authors: [['Yacine Merabet', 'y.merabet@univ-annaba.dz', 'LRI, Université Badji Mokhtar – Annaba', ubma.id], ['Amel Bensaci', 'a.bensaci@univ-annaba.dz', 'Faculté de Médecine, Université Badji Mokhtar – Annaba', ubma.id]] },
    { title: 'Réseaux de neurones à graphes pour la prédiction du rendement agricole dans la wilaya de Guelma', theme: 'Apprentissage profond', kw: ['GNN', 'Agriculture', 'Prédiction'], submitter: author.id, authors: [['Walid Mansouri', 'w.mansouri@univ-guelma.dz', 'Université 8 Mai 1945 – Guelma', guelma.id], ['Nadia Boughida', 'n.boughida@univ-guelma.dz', 'Université 8 Mai 1945 – Guelma', guelma.id]] },
    { title: 'Correction orthographique de l’arabe standard par modèles séquence-à-séquence', theme: 'Traitement automatique de la langue arabe', kw: ['Arabe', 'Seq2Seq', 'Correction'], submitter: author.id, authors: [['Walid Mansouri', 'w.mansouri@univ-guelma.dz', 'Université 8 Mai 1945 – Guelma', guelma.id]] },
    { title: 'Détection de défauts sur pièces industrielles par vision et apprentissage auto-supervisé', theme: 'Vision par ordinateur', kw: ['Contrôle qualité', 'Auto-supervisé', 'Industrie 4.0'], submitter: author.id, authors: [['Nadia Boughida', 'n.boughida@univ-guelma.dz', 'Université 8 Mai 1945 – Guelma', guelma.id], ['Walid Mansouri', 'w.mansouri@univ-guelma.dz', 'Université 8 Mai 1945 – Guelma', guelma.id]] },
    { title: 'Compression de réseaux convolutifs par élagage structuré pour l’inférence embarquée', theme: 'Apprentissage profond', kw: ['Élagage', 'Embarqué', 'CNN'], submitter: author.id, authors: [['Walid Mansouri', 'w.mansouri@univ-guelma.dz', 'Université 8 Mai 1945 – Guelma', guelma.id]] },
    { title: 'Grands modèles de langage pour la génération de résumés juridiques en arabe', theme: 'Traitement automatique de la langue arabe', kw: ['LLM', 'Résumé automatique', 'Droit'], submitter: authorUsthb.id, authors: [['Lyes Kechiche', 'l.kechiche@usthb.dz', 'USTHB, Alger', usthb.id], ['Rym Ouali', 'r.ouali@usthb.dz', 'USTHB, Alger', usthb.id]] },
    { title: 'Segmentation des tumeurs cérébrales en IRM par architectures hybrides CNN-Transformer', theme: 'IA pour la santé', kw: ['IRM', 'Segmentation', 'Transformer'], submitter: authorUsthb.id, authors: [['Rym Ouali', 'r.ouali@usthb.dz', 'USTHB, Alger', usthb.id]] },
    { title: 'Apprentissage par renforcement profond pour la gestion d’un micro-réseau électrique', theme: 'Apprentissage profond', kw: ['Renforcement', 'Énergie', 'Micro-réseau'], submitter: authorUsthb.id, authors: [['Lyes Kechiche', 'l.kechiche@usthb.dz', 'USTHB, Alger', usthb.id]] },
    { title: 'Suivi multi-objets en temps réel pour la vidéosurveillance du trafic urbain', theme: 'Vision par ordinateur', kw: ['Suivi multi-objets', 'Temps réel', 'Trafic'], submitter: authorUsthb.id, authors: [['Rym Ouali', 'r.ouali@usthb.dz', 'USTHB, Alger', usthb.id], ['Lyes Kechiche', 'l.kechiche@usthb.dz', 'USTHB, Alger', usthb.id]] },
  ]
  const abstract = (t: string) =>
    `Cette communication présente nos travaux sur « ${t.toLowerCase()} ». Nous décrivons la problématique, l’état de l’art, la méthodologie proposée et une évaluation expérimentale sur des données réelles, puis discutons des limites et des perspectives de ce travail dans le contexte algérien.`
  const created: string[] = []
  for (const [i, p] of papers.entries()) {
    const pdf = await manuscript(p.title, p.authors.map((a) => a[0]), p.authors[0][2], abstract(p.title))
    const number = `CIIA2027-${String(i + 1).padStart(4, '0')}`
    const original = await saveFile({ buffer: pdf, originalName: `${p.title.slice(0, 40).replace(/[^\p{L}\d]+/gu, '_')}.pdf`, mimeType: 'application/pdf', ownerId: p.submitter, folder: 'submissions/original' })
    const anon = await saveFile({ buffer: await anonymizePdf(pdf, 'Manuscrit'), originalName: `${number}-anonyme-v1.pdf`, mimeType: 'application/pdf', folder: 'submissions/anonymized' })
    const s = await prisma.submission.create({
      data: {
        number,
        eventId: ciia.id,
        submitterId: p.submitter,
        themeId: theme(p.theme),
        title: p.title,
        abstract: abstract(p.title),
        keywords: p.kw,
        createdAt: new Date(Date.now() - (30 - i * 2) * 86400_000),
        authors: { create: p.authors.map(([fullName, email, affiliation, institutionId], k) => ({ position: k + 1, fullName, email, affiliation, institutionId, isCorresponding: k === 0 })) },
        files: { create: { version: 1, originalFileId: original.id, anonymizedFileId: anon.id } },
      },
    })
    created.push(s.id)
  }
  const assignment = await autoAssign(ciia.id, null)
  console.log(`  ${assignment.created} affectations créées, avertissements : ${assignment.warnings.length}`)

  // Quelques évaluations déjà rendues (dont celles de l'évaluateur de démonstration)
  const criteria = await prisma.evaluationCriterion.findMany({ where: { eventId: ciia.id }, orderBy: { position: 'asc' } })
  const assignments = await prisma.evaluatorAssignment.findMany({ where: { submission: { eventId: ciia.id } }, include: { submission: true }, orderBy: [{ submission: { number: 'asc' } }, { anonLabel: 'asc' }] })
  const toEvaluate = assignments.filter((a) => ['CIIA2027-0005', 'CIIA2027-0006', 'CIIA2027-0009'].includes(a.submission.number) || (a.submission.number === 'CIIA2027-0010' && a.anonLabel === 'Évaluateur A'))
  for (const a of toEvaluate) {
    const scores = Object.fromEntries(criteria.map((c) => [c.key, 3 + Math.floor(rand() * 3)]))
    const overall = weightedScore(criteria.map((c) => ({ weight: Number(c.weight), maxScore: c.maxScore, score: scores[c.key] })))
    const rec = overall >= 15 ? 'ACCEPT' : overall >= 12 ? 'MINOR_REVISION' : 'REJECT'
    await prisma.evaluation.create({
      data: {
        assignmentId: a.id,
        overallScore: overall,
        recommendation: rec,
        generalAssessment: 'Travail pertinent et bien positionné par rapport à l’état de l’art. La démarche expérimentale est globalement solide.',
        commentsToAuthors: 'La contribution est intéressante. Il serait utile de comparer l’approche à des références récentes et de discuter plus en détail les limites de l’étude.',
        confidentialComments: 'Contribution solide ; je recommande l’acceptation si les comparaisons demandées sont ajoutées.',
        scores: { create: criteria.map((c) => ({ criterionId: c.id, score: scores[c.key] })) },
      },
    })
    await prisma.evaluatorAssignment.update({ where: { id: a.id }, data: { status: 'SUBMITTED' } })
  }

  // ───────── JSI'26 : communications acceptées (pour les actes M7) ─────────
  const jsiThemes = jsi.themes
  const jsiPapers = [
    ['Ordonnancement multi-objectif des ateliers flexibles par algorithme génétique hybride', 'Recherche opérationnelle', ['Ordonnancement', 'Métaheuristiques', 'Multi-objectif']],
    ['Optimisation des requêtes dans les bases de données orientées graphes', 'Bases de données', ['Bases graphes', 'Optimisation', 'Requêtes']],
    ['Une approche dirigée par les modèles pour la génération de tests logiciels', 'Génie logiciel', ['IDM', 'Tests', 'Génération']],
  ] as const
  for (const [i, [title, th, kw]] of jsiPapers.entries()) {
    const pdf = await manuscript(title, ['Walid Mansouri'], 'Université 8 Mai 1945 – Guelma', abstract(title), false)
    const number = `JSI2026-${String(i + 1).padStart(4, '0')}`
    const original = await saveFile({ buffer: pdf, originalName: `${number}.pdf`, mimeType: 'application/pdf', ownerId: author.id, folder: 'submissions/original' })
    const anon = await saveFile({ buffer: await anonymizePdf(pdf, 'Manuscrit'), originalName: `${number}-anonyme-v1.pdf`, mimeType: 'application/pdf', folder: 'submissions/anonymized' })
    const s = await prisma.submission.create({
      data: {
        number,
        eventId: jsi.id,
        submitterId: author.id,
        themeId: jsiThemes.find((t) => t.name === th)!.id,
        title,
        abstract: abstract(title),
        keywords: [...kw],
        status: 'UNDER_REVIEW',
        createdAt: new Date('2026-11-02T10:00:00Z'),
        authors: { create: [{ position: 1, fullName: 'Walid Mansouri', email: 'w.mansouri@univ-guelma.dz', affiliation: 'Université 8 Mai 1945 – Guelma', institutionId: guelma.id, isCorresponding: true }] },
        files: { create: { version: 1, originalFileId: original.id, anonymizedFileId: anon.id } },
      },
    })
    await autoAssign(jsi.id, null, [s.id])
    const jas = await prisma.evaluatorAssignment.findMany({ where: { submissionId: s.id } })
    const jsiCriteria = await prisma.evaluationCriterion.findMany({ where: { eventId: jsi.id } })
    for (const a of jas) {
      const scores = Object.fromEntries(jsiCriteria.map((c) => [c.key, 4 + (i % 2)]))
      await prisma.evaluation.create({
        data: {
          assignmentId: a.id,
          overallScore: weightedScore(jsiCriteria.map((c) => ({ weight: Number(c.weight), maxScore: c.maxScore, score: scores[c.key] }))),
          recommendation: 'ACCEPT',
          generalAssessment: 'Travail de qualité, bien rédigé et pertinent pour la journée.',
          commentsToAuthors: 'Article clair et bien structuré ; quelques coquilles à corriger dans la version finale.',
          scores: { create: jsiCriteria.map((c) => ({ criterionId: c.id, score: scores[c.key] })) },
        },
      })
      await prisma.evaluatorAssignment.update({ where: { id: a.id }, data: { status: 'SUBMITTED' } })
    }
    await prisma.submission.update({ where: { id: s.id }, data: { status: 'ACCEPTED' } })
    await prisma.submissionDecision.create({ data: { submissionId: s.id, decision: 'ACCEPT', comment: 'Félicitations, votre communication est retenue pour une présentation orale.', version: 1, decidedById: labDirector.id, createdAt: new Date('2026-11-30T10:00:00Z') } })
    await prisma.generatedDocument.create({ data: { kind: 'EVALUATION_REPORT', verificationCode: `RAP-2026-JSI${i + 1}${code(4)}`, eventId: jsi.id, submissionId: s.id } })
  }

  // ───────── Inscriptions : 30 participants CIIA 2027 (3 catégories, CDC § 6) — 24 ici + 6 étudiants à matricule plus bas ─────────
  console.log('→ Inscriptions et paiements simulés…')
  const firstNames = ['Amine', 'Sarah', 'Karim', 'Lina', 'Mehdi', 'Nour', 'Riad', 'Ines', 'Yanis', 'Asma', 'Bilal', 'Hiba', 'Sofiane', 'Rania', 'Adel', 'Meriem', 'Hamza', 'Chaima', 'Nassim', 'Dounia', 'Fares', 'Selma', 'Ilyes', 'Amira', 'Zakaria', 'Kenza', 'Anis', 'Wafa', 'Oussama', 'Lydia']
  const lastNames = ['Benali', 'Touati', 'Bouchareb', 'Haddad', 'Saidani', 'Boudjemaa', 'Khelil', 'Meziane', 'Amrani', 'Chabane', 'Belkacem', 'Rahmani', 'Ferhat', 'Guerfi', 'Lounis']
  const institutions = ['Université Badji Mokhtar – Annaba', 'Université 8 Mai 1945 – Guelma', 'Université des Sciences et de la Technologie Houari Boumediene', 'Université Frères Mentouri – Constantine 1', 'Université de Sfax']
  const cats: ParticipantCategory[] = ['PRESENTER', 'LISTENER', 'STUDENT']
  const ciiaFees = { PRESENTER: 12000, LISTENER: 5000, STUDENT: 2500, STAFF: 4000 }
  const { sha256, randomToken } = await import('../src/common/auth.js')
  async function register(eventId: string, slug: string, first: string, last: string, email: string, inst: string, cat: ParticipantCategory, base: number, userId?: string, createdAt?: Date, delta = 0) {
    const amount = base + delta
    return prisma.registration.create({
      data: {
        reference: `INS-2026-${code(6)}`,
        eventId,
        userId,
        firstName: first,
        lastName: last,
        email,
        institution: inst,
        category: cat,
        basePrice: base,
        negotiatedPrice: amount,
        priceDelta: delta,
        amount,
        status: amount > 0 ? 'PENDING_PAYMENT' : 'CONFIRMED',
        confirmedAt: amount > 0 ? null : new Date(),
        badgeNumber: `${slug.split('-')[0].toUpperCase()}-${code(6)}`,
        qrToken: randomToken(18),
        accessTokenHash: sha256(randomToken(24)),
        createdAt: createdAt ?? new Date(Date.now() - Math.floor(rand() * 40) * 86400_000),
      },
    })
  }
  async function settlePaid(regId: string, eventId: string, amount: number, provider: 'CIB' | 'EDAHABIA' | 'SATIM', failedFirst = false) {
    if (failedFirst) {
      await prisma.paymentTransaction.create({ data: { registrationId: regId, reference: `TX-2026-${code(10)}`, idempotencyKey: `seed-${regId}-1`, provider, amount, status: 'FAILED', failureReason: 'Fonds insuffisants', cardLast4: '0002', completedAt: new Date() } })
    }
    const t = await prisma.paymentTransaction.create({ data: { registrationId: regId, reference: `TX-2026-${code(10)}`, idempotencyKey: `seed-${regId}-2`, provider, amount, status: 'SUCCEEDED', cardLast4: '4242', completedAt: new Date() } })
    await prisma.payment.create({ data: { registrationId: regId, transactionId: t.id, amount, provider } })
    await prisma.registration.update({ where: { id: regId }, data: { status: 'CONFIRMED', confirmedAt: new Date() } })
    await ensureDocuments(regId, eventId, ['RECEIPT', 'BADGE'])
  }
  for (let i = 0; i < 24; i++) {
    const cat = cats[i % 3]
    const first = firstNames[i]
    const last = lastNames[i % lastNames.length]
    const email = `${first.toLowerCase()}.${last.toLowerCase()}${i}@exemple.dz`
    // Quelques tarifs négociés (−200 / +100 DA)
    const delta = i % 5 === 1 ? -200 : i % 5 === 2 ? 100 : 0
    const reg = await register(ciia.id, 'ciia-2027', first, last, email, pick(institutions), cat, ciiaFees[cat], undefined, undefined, delta)
    if (i < 18) await settlePaid(reg.id, ciia.id, ciiaFees[cat] + delta, pick(['CIB', 'EDAHABIA', 'SATIM'] as const), i % 7 === 3)
    else if (i < 21) {
      await prisma.paymentTransaction.create({ data: { registrationId: reg.id, reference: `TX-2026-${code(10)}`, idempotencyKey: `seed-${reg.id}-f`, provider: 'CIB', amount: ciiaFees[cat] + delta, status: 'FAILED', failureReason: 'Transaction refusée par la banque émettrice', cardLast4: '0002', completedAt: new Date() } })
    }
  }

  // Le participant de démonstration : inscrit et payé à la JSI'26 ; en attente à la CIIA
  const pReg = await register(jsi.id, 'jsi-2026', 'Yacine', 'Merabet', participant.email!, 'Université Badji Mokhtar – Annaba', 'PRESENTER', 8000, participant.id, undefined, -200)
  await settlePaid(pReg.id, jsi.id, 7800, 'CIB')

  // JSI'26 : quelques inscrits supplémentaires
  for (let i = 0; i < 8; i++) {
    const cat = cats[i % 3]
    const reg = await register(jsi.id, 'jsi-2026', firstNames[29 - i], lastNames[(i + 3) % lastNames.length], `jsi.${i}@exemple.dz`, pick(institutions), cat, defaultFees[cat])
    if (i < 6) await settlePaid(reg.id, jsi.id, defaultFees[cat], 'EDAHABIA')
  }

  // Inscriptions d'étudiants (comptes par matricule) : JSI'26, CIIA 2027, séminaire passé
  const stEmail = (u: (typeof studentUsers)[number]) => u.email ?? `etu.${u.matricule}@etu.univ-annaba.dz`
  const stDelta = [0, -50, 0, 30, -20, 0, 0, -50, 20, 0]
  for (const [i, u] of studentUsers.slice(0, 10).entries()) {
    const base = defaultFees.STUDENT
    const reg = await register(jsi.id, 'jsi-2026', u.firstName, u.lastName, stEmail(u), 'Université Badji Mokhtar – Annaba', 'STUDENT', base, u.id, undefined, base > 0 ? stDelta[i] : 0)
    if (base > 0 && i < 8) await settlePaid(reg.id, jsi.id, base + stDelta[i], pick(['CIB', 'EDAHABIA'] as const), i === 4)
  }
  for (const [i, u] of studentUsers.slice(10, 16).entries()) {
    const base = ciiaFees.STUDENT
    const delta = i % 3 === 1 ? -100 : 0
    const reg = await register(ciia.id, 'ciia-2027', u.firstName, u.lastName, stEmail(u), 'Université Badji Mokhtar – Annaba', 'STUDENT', base, u.id, undefined, delta)
    if (i < 4) await settlePaid(reg.id, ciia.id, base + delta, 'EDAHABIA')
  }
  const studentPast: Array<{ id: string }> = []
  for (const u of studentUsers.slice(16, 20)) {
    const reg = await register(past.id, 'sem-rayonnements-2026', u.firstName, u.lastName, stEmail(u), 'Université Badji Mokhtar – Annaba', 'STUDENT', 0, u.id, daysFromNow(-33))
    await ensureDocuments(reg.id, past.id, ['BADGE'])
    studentPast.push(reg)
  }

  // Séminaire passé : présences enregistrées et attestations délivrées
  const pastFees = { PRESENTER: 3000, LISTENER: 1500, STUDENT: 0, STAFF: 1000 }
  const pastParticipant = await register(past.id, 'sem-rayonnements-2026', 'Yacine', 'Merabet', participant.email!, 'Université Badji Mokhtar – Annaba', 'LISTENER', 1500, participant.id, daysFromNow(-40))
  await settlePaid(pastParticipant.id, past.id, 1500, 'CIB')
  const pastRegs = [pastParticipant]
  for (let i = 0; i < 9; i++) {
    const cat = cats[i % 3]
    const reg = await register(past.id, 'sem-rayonnements-2026', firstNames[i + 5], lastNames[(i + 7) % lastNames.length], `sem.${i}@exemple.dz`, pick(institutions), cat, pastFees[cat], undefined, daysFromNow(-35))
    if (pastFees[cat] > 0) await settlePaid(reg.id, past.id, pastFees[cat], 'SATIM')
    else await ensureDocuments(reg.id, past.id, ['BADGE'])
    pastRegs.push(reg)
  }
  for (const [i, r] of pastRegs.entries()) {
    if (i === 9) continue // un inscrit absent : pas d'attestation
    await prisma.attendance.create({ data: { registrationId: r.id, day: daysFromNow(-20), checkedById: ats.id, checkedInAt: new Date(daysFromNow(-20).getTime() + 8.5 * 3600_000) } })
    if (i % 2 === 0) await prisma.attendance.create({ data: { registrationId: r.id, day: daysFromNow(-19), checkedById: ats.id, checkedInAt: new Date(daysFromNow(-19).getTime() + 8.75 * 3600_000) } })
    await ensureDocuments(r.id, past.id, ['CERTIFICATE'])
  }
  for (const [i, r] of studentPast.entries()) {
    if (i === 3) continue // un étudiant absent
    await prisma.attendance.create({ data: { registrationId: r.id, day: daysFromNow(-20), checkedById: ats.id, checkedInAt: new Date(daysFromNow(-20).getTime() + 9 * 3600_000) } })
    await ensureDocuments(r.id, past.id, ['CERTIFICATE'])
  }
  // Code d'attestation stable pour la démonstration de la vérification publique
  await prisma.generatedDocument.update({ where: { kind_registrationId: { kind: 'CERTIFICATE', registrationId: pastParticipant.id } }, data: { verificationCode: 'ATT-2026-DEMO2026' } })

  // ───────── M6 : hébergements ─────────
  await prisma.accommodation.createMany({
    data: [
      { eventId: ciia.id, name: 'Résidence universitaire Sidi Amar 3', address: 'Campus Sidi Amar, Annaba', kind: 'Résidence universitaire', totalRooms: 25, pricePerNight: 800, checkInFrom: d('2027-03-14'), checkOutUntil: d('2027-03-18') },
      { eventId: ciia.id, name: 'Hôtel conventionné Seybouse', address: 'Cours de la Révolution, Annaba', kind: 'Hôtel conventionné', totalRooms: 2, pricePerNight: 6500, checkInFrom: d('2027-03-14'), checkOutUntil: d('2027-03-18') },
      { eventId: jsi.id, name: 'Résidence universitaire El Bouni', address: 'El Bouni, Annaba', kind: 'Résidence universitaire', totalRooms: 10, pricePerNight: 600, checkInFrom: d('2026-12-15'), checkOutUntil: d('2026-12-18') },
    ],
  })

  // ───────── Notifications de bienvenue ─────────
  const welcome = [
    [labDirector.id, 'Avis demandé sur une proposition', '« Journée d’Étude sur l’Intelligence Artificielle de Confiance » attend votre avis officiel (PDF).', `/espace/manifestations/${jeiac.id}`],
    [dean.id, 'Nouvelle proposition à valider', '« Workshop sur la Cybersécurité des Systèmes d’Information » attend votre décision (accepter ou refuser la demande).', `/espace/manifestations/${wcyber.id}`],
    [rectorate.id, 'Demande acceptée par le doyen — validation finale attendue', '« Séminaire National sur les Énergies Renouvelables » attend la validation finale et l’attribution du budget.', `/espace/manifestations/${snenr.id}`],
    [president.id, 'Évaluations en cours — CIIA 2027', '12 soumissions ont été affectées automatiquement à 2 évaluateurs chacune.', '/espace/comite'],
    [organizer.id, 'Votre proposition a été refusée par le Rectorat', '« Hackathon UBMA Innovation 2026 » : chevauchement avec la période des examens.', `/espace/manifestations/${hack.id}`],
  ] as const
  for (const [userId, title, body, href] of welcome) await prisma.notification.create({ data: { userId, type: 'seed', title, body, href } })

  // Objectifs annuels du tableau de bord (définis par le Rectorat)
  const thisYear = new Date().getUTCFullYear()
  for (const [year, events, participants, submissions, budget] of [[thisYear, 12, 900, 120, 6_000_000], [thisYear + 1, 15, 1200, 160, 7_500_000]] as const)
    await prisma.dashboardTarget.create({ data: { year, events, participants, submissions, budgetEnvelope: budget, updatedById: rectorate.id } })

  void deptHead
  const counts = {
    utilisateurs: await prisma.user.count(),
    manifestations: await prisma.event.count(),
    soumissions: await prisma.submission.count(),
    affectations: await prisma.evaluatorAssignment.count(),
    inscriptions: await prisma.registration.count(),
    paiements: await prisma.payment.count(),
  }
  console.log('✓ Base de démonstration prête', counts)
  // Identifiants des comptes : fichier local, jamais versionné ni affiché dans l'interface.
  // Date de soumission de chaque dossier = dernière action « Soumission » de son historique.
  await prisma.$executeRaw`UPDATE "Event" e SET "submittedAt" = v.at FROM (SELECT "eventId", max("createdAt") AS at FROM "EventValidation" WHERE action = 'SUBMIT' GROUP BY "eventId") v WHERE v."eventId" = e.id`
  await fs.writeFile(CREDENTIALS_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), commonPassword: !!FIXED_PASSWORD, accounts: credentials.sort((a, b) => a.ordre - b.ordre).map(({ ordre: _o, ...c }) => c) }, null, 2), { mode: 0o600 })
  console.log(`  ${credentials.length} comptes créés (matricule unique chacun).`)
  console.log(FIXED_PASSWORD ? '  Mot de passe commun imposé par SEED_PASSWORD.' : `  Identifiants et mots de passe individuels : ${CREDENTIALS_FILE}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
