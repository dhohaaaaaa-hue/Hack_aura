/**
 * Jeu de démonstration (CDC § 6) — vide la base puis la recharge.
 * Mot de passe commun des comptes : demo1234
 */
import { prisma } from '../src/db.js'
import { hashPassword } from '../src/lib/auth.js'
import type { Profile } from '../src/generated/prisma/client.js'
import { seedDemoEvents } from './seed-events.js'

export const DEMO_PASSWORD = 'demo1234'

async function wipe() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  if (tables.length) await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`)
}

async function main() {
  await wipe()
  const hash = await hashPassword(DEMO_PASSWORD)

  // Référentiel
  const ubma = await prisma.institution.create({ data: { name: 'Université Badji Mokhtar – Annaba', city: 'Annaba', isHost: true } })
  const usthb = await prisma.institution.create({ data: { name: 'USTHB – Alger', city: 'Alger' } })
  const guelma = await prisma.institution.create({ data: { name: 'Université 8 Mai 1945 – Guelma', city: 'Guelma' } })
  const lyon = await prisma.institution.create({ data: { name: 'Université Claude Bernard Lyon 1', city: 'Lyon' } })
  const sfax = await prisma.institution.create({ data: { name: 'Université de Sfax', city: 'Sfax' } })

  const fsi = await prisma.faculty.create({ data: { name: 'Faculté des Sciences de l’Ingéniorat', institutionId: ubma.id } })
  const fs = await prisma.faculty.create({ data: { name: 'Faculté des Sciences', institutionId: ubma.id } })
  const info = await prisma.department.create({ data: { name: 'Département d’Informatique', facultyId: fsi.id } })
  const elec = await prisma.department.create({ data: { name: 'Département d’Électronique', facultyId: fsi.id } })
  const phys = await prisma.department.create({ data: { name: 'Département de Physique', facultyId: fs.id } })
  const lri = await prisma.laboratory.create({ data: { name: 'Laboratoire de Recherche en Informatique', code: 'LRI', departmentId: info.id } })
  const labged = await prisma.laboratory.create({ data: { name: 'Laboratoire de Gestion Électronique de Documents', code: 'LabGED', departmentId: info.id } })
  await prisma.laboratory.create({ data: { name: 'Laboratoire d’Automatique et Signaux', code: 'LASA', departmentId: elec.id } })
  await prisma.laboratory.create({ data: { name: 'Laboratoire de Physique des Rayonnements', code: 'LPR', departmentId: phys.id } })

  const host = { institutionId: ubma.id, facultyId: fsi.id, departmentId: info.id }
  const mk = (email: string, firstName: string, lastName: string, profile: Profile, extra: Partial<{ institutionId: string; facultyId: string | null; departmentId: string | null; laboratoryId: string | null }> = {}) =>
    prisma.user.create({ data: { email, firstName, lastName, profile, passwordHash: hash, ...host, ...extra } })

  const users = {
    organizer: await mk('a.bouzid@univ-annaba.dz', 'Amel', 'Bouzid', 'A2_TEACHER', { laboratoryId: lri.id }),
    labDirector: await mk('n.farah@univ-annaba.dz', 'Nabil', 'Farah', 'N4_LAB_DIRECTOR', { laboratoryId: lri.id }),
    department: await mk('chef.info@univ-annaba.dz', 'Mourad', 'Kaddour', 'N1_DEPARTMENT'),
    dean: await mk('doyen.fsi@univ-annaba.dz', 'Rachid', 'Boukhalfa', 'N2_FACULTY', { departmentId: null }),
    deanFs: await mk('doyen.fs@univ-annaba.dz', 'Leila', 'Hamidi', 'N2_FACULTY', { facultyId: fs.id, departmentId: null }),
    rectorate: await mk('rectorat@univ-annaba.dz', 'Samia', 'Belhadj', 'N3_RECTORATE', { facultyId: null, departmentId: null }),
    ats: await mk('ats@univ-annaba.dz', 'Nadia', 'Belaid', 'A3_ATS', { facultyId: null, departmentId: null }),
    student: await mk('etudiant@univ-annaba.dz', 'Yacine', 'Merabet', 'A1_STUDENT', { laboratoryId: lri.id }),
    president: await mk('k.benmerzoug@univ-annaba.dz', 'Karima', 'Benmerzoug', 'A2_TEACHER', { laboratoryId: lri.id }),
    evaluator: await mk('r.hamdi@univ-annaba.dz', 'Riad', 'Hamdi', 'A2_TEACHER', { laboratoryId: labged.id }),
    evaluator2: await mk('l.mansouri@univ-annaba.dz', 'Lamia', 'Mansouri', 'A2_TEACHER', { laboratoryId: labged.id }),
    evaluator3: await mk('h.zerguine@univ-annaba.dz', 'Hichem', 'Zerguine', 'A2_TEACHER', { departmentId: elec.id }),
    externalLyon: await mk('s.laurent@univ-lyon1.fr', 'Sophie', 'Laurent', 'EXTERNAL', { institutionId: lyon.id, facultyId: null, departmentId: null }),
    externalSfax: await mk('a.chaouch@usf.tn', 'Anis', 'Chaouch', 'EXTERNAL', { institutionId: sfax.id, facultyId: null, departmentId: null }),
    author: await mk('w.mansouri@univ-guelma.dz', 'Walid', 'Mansouri', 'EXTERNAL', { institutionId: guelma.id, facultyId: null, departmentId: null }),
    authorUsthb: await mk('l.kechiche@usthb.dz', 'Lynda', 'Kechiche', 'EXTERNAL', { institutionId: usthb.id, facultyId: null, departmentId: null }),
    admin: await mk('admin@univ-annaba.dz', 'Admin', 'R6', 'ADMIN', { facultyId: null, departmentId: null }),
  }

  await seedDemoEvents({ users, institutions: { ubma, usthb, guelma, lyon, sfax }, fsi, fs, info, lri })

  console.log(`Jeu de démonstration chargé : ${await prisma.user.count()} comptes, ${await prisma.event.count()} événements. Mot de passe : ${DEMO_PASSWORD}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
