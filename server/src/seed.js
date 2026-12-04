// Jeu de données de démonstration (réinitialise la base).
//  * Base étudiants : matricule = année d'inscription + 8 chiffres aléatoires (ex. 202348291037)
//  * Enseignants et personnels : identifiant = adresse e-mail institutionnelle
//  * 1 conférence en cours d'appel, 4 thèmes, 6 membres du comité (dont 2 externes),
//    12 soumissions de 3 établissements, 30 inscrits répartis sur les 3 catégories
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import PDFDocument from 'pdfkit';
import { config } from './config.js';
import { initDb, one, run, all, tx } from './db.js';
import { documentCode } from './services/documents.js';
import { audit } from './services/audit.js';

const DEMO_PASSWORD = 'demo1234';
const DOMAIN = 'univ-demo.dz';

// PRNG déterministe : la base générée est identique à chaque réinitialisation
let state = 20261204;
const rand = () => { state = (state + 0x6d2b79f5) | 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pickOne = (a) => a[Math.floor(rand() * a.length)];
const digits = (n) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join('');
const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

const FIRST_M = ['Karim', 'Yacine', 'Mohamed', 'Amine', 'Sofiane', 'Rachid', 'Nadir', 'Walid', 'Hichem', 'Bilal', 'Farid', 'Mourad', 'Samir', 'Ilyes', 'Anis', 'Djamel', 'Omar', 'Reda', 'Lotfi', 'Adel', 'Riad', 'Nassim', 'Hamza', 'Zakaria', 'Islam'];
const FIRST_F = ['Amina', 'Leila', 'Samia', 'Nadia', 'Meriem', 'Sarah', 'Imane', 'Lina', 'Yasmine', 'Asma', 'Rania', 'Khadidja', 'Nesrine', 'Fatima', 'Hanane', 'Selma', 'Wafa', 'Ines', 'Chaima', 'Dounia', 'Lydia', 'Souad'];
const LAST = ['Benali', 'Haddad', 'Mansouri', 'Bouzid', 'Amrani', 'Ferhat', 'Kaci', 'Cherif', 'Brahimi', 'Belkacem', 'Saidi', 'Taleb', 'Meziane', 'Hamdi', 'Rahmani', 'Zerrouki', 'Boudiaf', 'Khelifi', 'Larbi', 'Mebarki', 'Ouali', 'Djebbar', 'Toumi', 'Slimani', 'Aissaoui', 'Bensalem', 'Guerfi', 'Hamidi', 'Lounis', 'Mokrani', 'Naceri', 'Rezig', 'Tahri', 'Yahiaoui', 'Zitouni', 'Benkhelifa', 'Chaouch', 'Derradji', 'Ghezali', 'Kadri'];

const ymd = (offsetDays) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 10);
const dt = (offsetDays) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 19).replace('T', ' ');

function writePdf(file, title, abstract) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 60 });
    const out = fs.createWriteStream(file);
    doc.pipe(out);
    doc.font('Times-Bold').fontSize(18).text(title, { align: 'center' }).moveDown();
    doc.font('Times-Italic').fontSize(10).text('Version anonymisée pour évaluation en double aveugle', { align: 'center' }).moveDown(2);
    doc.font('Times-Bold').fontSize(12).text('Résumé').moveDown(0.3);
    doc.font('Times-Roman').fontSize(11).text(abstract, { align: 'justify' }).moveDown();
    for (const h of ['1. Introduction', '2. État de l’art', '3. Méthodologie', '4. Résultats', '5. Conclusion']) {
      doc.font('Times-Bold').fontSize(12).text(h).moveDown(0.3);
      doc.font('Times-Roman').fontSize(11).text('Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed non risus. Suspendisse lectus tortor, dignissim sit amet, adipiscing nec, ultricies sed, dolor. Cras elementum ultrices diam. Maecenas ligula massa, varius a, semper congue, euismod non, mi. '.repeat(3), { align: 'justify' }).moveDown();
    }
    doc.end();
    out.on('finish', resolve);
  });
}

export async function seed({ file = config.dbFile, quiet = false } = {}) {
  if (file !== ':memory:') for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
  fs.rmSync(config.uploadDir, { recursive: true, force: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });
  initDb(file);
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);

  // ---------- Établissements et structures ----------
  const inst = {};
  for (const [code, name, city, internal] of [
    ['UDEM', 'Université de démonstration', 'Alger', 1],
    ['UHP', 'Université des Hauts-Plateaux', 'Sétif', 0],
    ['ENST', 'École nationale des sciences et technologies', 'Oran', 0],
    ['CRNA', 'Centre de recherche en numérique appliqué', 'Constantine', 0],
    ['IMS', 'Institut méditerranéen des sciences', 'Marseille', 0],
  ]) inst[code] = Number(run('INSERT INTO institutions (code, name, city, internal) VALUES (?,?,?,?)', code, name, city, internal).lastInsertRowid);

  const unit = (kind, name, parent = null) => Number(run('INSERT INTO units (kind, name, parent_id) VALUES (?,?,?)', kind, name, parent).lastInsertRowid);
  const F1 = unit('faculty', 'Faculté des sciences exactes et de l’informatique');
  const F2 = unit('faculty', 'Faculté de technologie');
  const D1 = unit('department', 'Département d’informatique', F1);
  const D2 = unit('department', 'Département de mathématiques', F1);
  const D3 = unit('department', 'Département de génie électrique', F2);
  const LIAS = unit('lab', 'Laboratoire d’intelligence artificielle et systèmes (LIAS)', D1);
  const LMA = unit('lab', 'Laboratoire de mathématiques appliquées (LMA)', D2);

  const used = new Set();
  const addUser = (u) => {
    const info = run(`INSERT INTO users (login, email, password_hash, first_name, last_name, role, title, institution_id, unit_id, enrollment_year, level)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, u.login, u.email ?? u.login, u.password === null ? null : hash, u.first_name, u.last_name, u.role,
    u.title ?? null, u.institution_id ?? inst.UDEM, u.unit_id ?? null, u.enrollment_year ?? null, u.level ?? null);
    used.add(u.login);
    return Number(info.lastInsertRowid);
  };
  const staffEmail = (first, last, domain = DOMAIN) => {
    let base = `${strip(first)[0]}.${strip(last)}`; let e = `${base}@${domain}`; let i = 2;
    while (used.has(e)) e = `${base}${i++}@${domain}`;
    return e;
  };

  // ---------- Comptes de démonstration ----------
  const U = {};
  U.director = addUser({ login: 'k.benali@' + DOMAIN, first_name: 'Karim', last_name: 'Benali', role: 'lab_director', title: 'Pr', unit_id: LIAS });
  U.teacher = addUser({ login: 'a.haddad@' + DOMAIN, first_name: 'Amina', last_name: 'Haddad', role: 'teacher', title: 'Pr', unit_id: D1 });
  U.reviewer = addUser({ login: 'y.mansouri@' + DOMAIN, first_name: 'Yacine', last_name: 'Mansouri', role: 'teacher', title: 'Dr', unit_id: D1 });
  U.reviewer2 = addUser({ login: 'm.cherif@' + DOMAIN, first_name: 'Meriem', last_name: 'Cherif', role: 'teacher', title: 'Dr', unit_id: D2 });
  U.reviewer3 = addUser({ login: 'h.brahimi@' + DOMAIN, first_name: 'Hichem', last_name: 'Brahimi', role: 'teacher', title: 'MCA', unit_id: D3 });
  U.lmaDirector = addUser({ login: 'n.meziane@' + DOMAIN, first_name: 'Nadia', last_name: 'Meziane', role: 'lab_director', title: 'Pr', unit_id: LMA });
  U.dean = addUser({ login: 'r.bouzid@' + DOMAIN, first_name: 'Rachid', last_name: 'Bouzid', role: 'dean', title: 'Pr', unit_id: F1 });
  U.dean2 = addUser({ login: 'f.hamdi@' + DOMAIN, first_name: 'Farid', last_name: 'Hamdi', role: 'dean', title: 'Pr', unit_id: F2 });
  U.rector = addUser({ login: 'l.amrani@' + DOMAIN, first_name: 'Leila', last_name: 'Amrani', role: 'rector', title: 'Pr' });
  U.dept = addUser({ login: 'n.ferhat@' + DOMAIN, first_name: 'Nadir', last_name: 'Ferhat', role: 'dept', title: 'Dr', unit_id: D1 });
  U.ats = addUser({ login: 's.kaci@' + DOMAIN, first_name: 'Samia', last_name: 'Kaci', role: 'ats', unit_id: F1 });
  // Membres externes du comité et auteurs externes
  U.extUhp = addUser({ login: 'm.taleb@uhp-demo.dz', first_name: 'Mourad', last_name: 'Taleb', role: 'external', title: 'Pr', institution_id: inst.UHP });
  U.extCrna = addUser({ login: 'f.saidi@crna-demo.dz', first_name: 'Fatima', last_name: 'Saidi', role: 'external', title: 'Dr', institution_id: inst.CRNA });
  U.author = addUser({ login: 's.laurent@ims-demo.org', first_name: 'Sophie', last_name: 'Laurent', role: 'external', title: 'Dr', institution_id: inst.IMS });
  U.authorUhp = addUser({ login: 'w.rahmani@uhp-demo.dz', first_name: 'Walid', last_name: 'Rahmani', role: 'external', title: 'Dr', institution_id: inst.UHP });
  U.authorUhp2 = addUser({ login: 'i.zerrouki@uhp-demo.dz', first_name: 'Imane', last_name: 'Zerrouki', role: 'external', title: 'MCB', institution_id: inst.UHP });
  U.authorIms = addUser({ login: 'p.martin@ims-demo.org', first_name: 'Paul', last_name: 'Martin', role: 'external', title: 'Dr', institution_id: inst.IMS });

  // Enseignants (identifiant = e-mail généré prénom-initiale.nom@univ-demo.dz)
  const teacherIds = [U.teacher, U.reviewer, U.reviewer2, U.reviewer3];
  const units = [D1, D1, D1, D2, D2, D3, LIAS, LMA];
  for (let i = 0; i < 36; i++) {
    const female = rand() < 0.45;
    const first = pickOne(female ? FIRST_F : FIRST_M); const last = pickOne(LAST);
    const email = staffEmail(first, last);
    teacherIds.push(addUser({ login: email, first_name: first, last_name: last, role: 'teacher', title: pickOne(['Pr', 'Dr', 'MCA', 'MCB', 'MAA']), unit_id: pickOne(units) }));
  }

  // Base étudiants : matricule = année d'inscription + 8 chiffres aléatoires
  const LEVELS = { 2025: 'L1', 2024: 'L2', 2023: 'L3', 2022: 'M1', 2021: 'M2', 2020: 'Doctorat', 2019: 'Doctorat' };
  const studentIds = [];
  U.student = addUser({ login: '202348291037', email: 'yasmine.belkacem@etu.' + DOMAIN, first_name: 'Yasmine', last_name: 'Belkacem', role: 'student', unit_id: D1, enrollment_year: 2023, level: 'L3' });
  studentIds.push(U.student);
  for (let i = 0; i < 280; i++) {
    const year = pickOne([2019, 2020, 2021, 2021, 2022, 2022, 2023, 2023, 2024, 2024, 2025, 2025]);
    let mat; do { mat = `${year}${digits(8)}`; } while (used.has(mat));
    const female = rand() < 0.55;
    const first = pickOne(female ? FIRST_F : FIRST_M); const last = pickOne(LAST);
    let email = `${strip(first)}.${strip(last)}@etu.${DOMAIN}`; let k = 2;
    while (one('SELECT 1 FROM users WHERE email = ?', email)) email = `${strip(first)}.${strip(last)}${k++}@etu.${DOMAIN}`;
    studentIds.push(addUser({ login: mat, email, first_name: first, last_name: last, role: 'student', unit_id: pickOne([D1, D1, D2, D3]), enrollment_year: year, level: LEVELS[year] }));
  }

  // ---------- Salles (mock R13) ----------
  for (const [code, name, cap] of [['AMPHI-A', 'Amphithéâtre A', 320], ['AMPHI-B', 'Amphithéâtre B', 200], ['SALLE-CONF', 'Salle de conférences', 90], ['SALLE-12', 'Salle 12 (bloc pédagogique)', 40]]) {
    run('INSERT INTO rooms (code, name, capacity) VALUES (?,?,?)', code, name, cap);
  }
  run('INSERT INTO room_bookings (room_code, start_date, end_date, label) VALUES (?,?,?,?)', 'SALLE-CONF', ymd(21), ymd(22), 'Soutenances de doctorat');
  run('INSERT INTO room_bookings (room_code, start_date, end_date, label) VALUES (?,?,?,?)', 'AMPHI-B', ymd(30), ymd(30), 'Cérémonie de remise des diplômes');

  const user = (id) => one('SELECT * FROM users WHERE id = ?', id);
  const DESC = `La conférence réunit chercheurs, doctorants et praticiens autour des avancées récentes de l’intelligence artificielle et de leurs applications en santé, en énergie, en éducation et dans l’industrie.

Elle offre un espace d’échange entre les laboratoires nationaux et leurs partenaires internationaux, avec des sessions plénières, des communications orales et une session de posters réservée aux doctorants.`;

  // ---------- 1. Conférence en cours d'appel ----------
  const conf = tx(() => {
    const id = Number(run(`INSERT INTO events (slug, type, title, title_en, organizer_id, unit_id, start_date, end_date, venue, room_code, objectives, description, description_en,
      budget_requested, budget_allocated, resources_allocated, budget_code, status, cfp_open, cfp_deadline, review_deadline, notification_date, submission_format,
      reviewers_per_submission, fee_presenter, fee_listener, fee_student, housing_quota, submitted_at, published_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'published', ?,?,?,?,?, 2, 8000, 5000, 2000, 25, ?, ?, ?)`,
    'ciia-2027', 'conf_int', 'Conférence internationale sur l’intelligence artificielle et ses applications (CIIA 2027)',
    'International Conference on Artificial Intelligence and its Applications (CIIA 2027)', U.director, LIAS, ymd(62), ymd(63),
    'Amphithéâtre A — Campus principal', 'AMPHI-A',
    'Diffuser les travaux récents en IA appliquée.\nRenforcer la coopération entre laboratoires nationaux et internationaux.\nOffrir aux doctorants une tribune pour présenter leurs travaux.',
    DESC, 'The conference brings together researchers, PhD students and practitioners to discuss recent advances in artificial intelligence and its applications in health, energy, education and industry.',
    2400000, 2100000, 'Amphithéâtre A, 2 salles annexes, logistique audiovisuelle, 25 places en résidence', '21-13-04-IA', dt(-30), ymd(18), ymd(35), ymd(42),
    'Article complet de 6 à 10 pages au format IEEE, en français ou en anglais.\nLe fichier PDF doit être anonymisé : aucun nom ni affiliation dans le document.', dt(-40), dt(-30), dt(-45)).lastInsertRowid);
    run('INSERT INTO room_bookings (room_code, start_date, end_date, label, event_id) VALUES (?,?,?,?,?)', 'AMPHI-A', ymd(62), ymd(63), 'CIIA 2027', id);
    return id;
  });
  const themes = ['Apprentissage automatique et apprentissage profond', 'Traitement automatique des langues', 'Vision par ordinateur et imagerie médicale', 'IA pour l’énergie et les systèmes embarqués']
    .map((label, i) => Number(run('INSERT INTO themes (event_id, label, label_en) VALUES (?,?,?)', conf, label,
      ['Machine learning and deep learning', 'Natural language processing', 'Computer vision and medical imaging', 'AI for energy and embedded systems'][i]).lastInsertRowid));
  run(`INSERT INTO validations (event_id, level, decision, opinion, resources, author_id, created_at) VALUES (?, 'N2', 'approved', ?, ?, ?, ?)`, conf,
    'Intérêt scientifique avéré, en cohérence avec les axes du laboratoire LIAS. Ressources de la faculté mobilisables.', 'Amphithéâtre A, 2 salles annexes', U.dean, dt(-36));
  run(`INSERT INTO validations (event_id, level, decision, opinion, budget_allocated, budget_code, author_id, created_at) VALUES (?, 'N3', 'approved', ?, 2100000, '21-13-04-IA', ?, ?)`, conf,
    'Budget validé avec un ajustement de 12 % sur les frais de restauration.', U.rector, dt(-30));
  for (const [a, who, at] of [['Brouillon créé', U.director, dt(-45)], ['Proposition soumise (accusé de réception)', U.director, dt(-40)], ['Avis favorable de la faculté (N2)', U.dean, dt(-36)], ['Validation du rectorat (N3) — publication', U.rector, dt(-30)]]) {
    run('INSERT INTO audit_log (entity, entity_id, action, actor_id, actor_label, created_at) VALUES (?,?,?,?,?,?)', 'event', conf, a, who, `${user(who).first_name} ${user(who).last_name}`, at);
  }
  // Comité : 6 membres dont 2 externes
  for (const [uid, role, ext] of [[U.teacher, 'president', 0], [U.reviewer, 'reviewer', 0], [U.reviewer2, 'reviewer', 0], [U.reviewer3, 'reviewer', 0], [U.extUhp, 'reviewer', 1], [U.extCrna, 'reviewer', 1]]) {
    run('INSERT INTO committee_members (event_id, user_id, role, external, invited_at, accepted_at) VALUES (?,?,?,?,?,?)', conf, uid, role, ext, dt(-29), dt(-28));
  }

  // 12 soumissions de 3 établissements (UDEM, UHP, IMS)
  const SUBS = [
    ['Détection précoce de la rétinopathie diabétique par réseaux convolutifs légers', 2, 'UDEM', [teacherIds[6], teacherIds[7]], 'apprentissage profond, imagerie médicale, rétinopathie, CNN'],
    ['Un corpus annoté pour l’analyse de sentiments en arabe dialectal algérien', 1, 'UDEM', [teacherIds[8]], 'TALN, arabe dialectal, corpus, analyse de sentiments'],
    ['Prévision de la production photovoltaïque par réseaux récurrents', 3, 'UDEM', [teacherIds[9], teacherIds[10]], 'LSTM, photovoltaïque, séries temporelles'],
    ['Quantification de modèles pour microcontrôleurs basse consommation', 3, 'UDEM', [teacherIds[11]], 'TinyML, quantification, systèmes embarqués'],
    ['Segmentation de tumeurs cérébrales en IRM par architecture U-Net modifiée', 2, 'UHP', [U.authorUhp], 'U-Net, IRM, segmentation, imagerie médicale'],
    ['Apprentissage fédéré pour les données hospitalières réparties', 0, 'UHP', [U.authorUhp2], 'apprentissage fédéré, confidentialité, santé'],
    ['Traduction automatique neuronale kabyle–français à faibles ressources', 1, 'UHP', [U.authorUhp], 'traduction automatique, langues peu dotées, transformeurs'],
    ['Détection d’anomalies dans les réseaux électriques intelligents', 3, 'UHP', [U.authorUhp2], 'smart grid, détection d’anomalies, autoencodeurs'],
    ['Explicabilité des modèles de classification d’images médicales', 2, 'IMS', [U.author], 'XAI, explicabilité, imagerie médicale'],
    ['Apprentissage par renforcement pour la gestion de batteries', 3, 'IMS', [U.authorIms], 'apprentissage par renforcement, stockage, énergie'],
    ['Résumé automatique de textes scientifiques multilingues', 1, 'IMS', [U.author], 'résumé automatique, multilinguisme, LLM'],
    ['Robustesse adversariale des réseaux de neurones profonds', 0, 'IMS', [U.authorIms], 'robustesse, attaques adversariales, apprentissage profond'],
  ];
  const ABSTRACT = (t, kw) => `Ce travail porte sur ${t.charAt(0).toLowerCase() + t.slice(1)}. Nous proposons une approche originale évaluée sur des jeux de données publics et des données collectées localement. Les résultats expérimentaux montrent une amélioration significative par rapport aux méthodes de référence, tout en réduisant le coût de calcul. Nous discutons enfin des limites de l’étude et des perspectives d’application. Mots-clés : ${kw}.`;
  let seq = 0;
  for (const [title, th, instCode, authorIds, kw] of SUBS) {
    seq++;
    const number = `R6-${String(conf).padStart(2, '0')}-${String(seq).padStart(3, '0')}`;
    const fileName = `seed-${number}.pdf`;
    await writePdf(path.join(config.uploadDir, fileName), title, ABSTRACT(title, kw));
    const sid = Number(run(`INSERT INTO submissions (number, event_id, theme_id, submitter_id, title, abstract, keywords, file_path, file_name, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, number, conf, themes[th], authorIds[0], title, ABSTRACT(title, kw), kw, fileName, 'article.pdf', dt(-25 + seq)).lastInsertRowid);
    authorIds.forEach((aid, i) => {
      const a = user(aid);
      run('INSERT INTO submission_authors (submission_id, position, full_name, email, institution_id, affiliation) VALUES (?,?,?,?,?,?)',
        sid, i + 1, `${a.first_name} ${a.last_name}`, a.email, inst[instCode], one('SELECT name FROM institutions WHERE id = ?', inst[instCode]).name);
    });
    run('INSERT INTO audit_log (entity, entity_id, action, actor_id, actor_label, created_at) VALUES (?,?,?,?,?,?)', 'submission', sid, `Soumission reçue (${number})`, authorIds[0], `${user(authorIds[0]).first_name} ${user(authorIds[0]).last_name}`, dt(-25 + seq));
    documentCode('ack', 'submission', sid);
  }

  // 30 inscrits : 10 présentateurs, 12 auditeurs, 8 étudiants
  const fees = { presenter: 8000, listener: 5000, student: 2000 };
  const regsPlan = [
    ...Array.from({ length: 10 }, (_, i) => ({ category: 'presenter', uid: [teacherIds[6], teacherIds[8], teacherIds[9], teacherIds[11], U.authorUhp, U.authorUhp2, U.author, U.authorIms, teacherIds[7], teacherIds[10]][i] })),
    ...Array.from({ length: 12 }, (_, i) => ({ category: 'listener', uid: teacherIds[12 + i] })),
    ...Array.from({ length: 8 }, (_, i) => ({ category: 'student', uid: studentIds[5 + i * 7] })),
  ];
  regsPlan.forEach((p, i) => {
    const u = user(p.uid);
    const paid = i % 6 !== 5; // ~5 en attente de paiement
    const ref = `INS-SEED${String(i + 1).padStart(4, '0')}`;
    const instName = one('SELECT name FROM institutions WHERE id = ?', u.institution_id)?.name;
    const housing = u.institution_id !== inst.UDEM && i % 2 === 0 ? 1 : 0;
    const rid = Number(run(`INSERT INTO registrations (reference, event_id, user_id, first_name, last_name, email, affiliation, category, fee, payment_status, housing, housing_nights, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, ref, conf, u.id, u.first_name, u.last_name, u.email, instName, p.category, fees[p.category], paid ? 'paid' : 'pending', housing, housing ? 2 : 0, dt(-20 + i * 0.5)).lastInsertRowid);
    if (paid) {
      const tref = `TX-2026-SEED${String(i + 1).padStart(4, '0')}`;
      const pid = Number(run(`INSERT INTO payments (registration_id, transaction_ref, provider, amount, status, webhook_count, created_at, completed_at) VALUES (?,?,?,?, 'succeeded', 1, ?, ?)`,
        rid, tref, pickOne(['CIB', 'Dahabia', 'SATIM']), fees[p.category], dt(-20 + i * 0.5), dt(-20 + i * 0.5)).lastInsertRowid);
      run('UPDATE registrations SET transaction_ref = ?, paid_at = ? WHERE id = ?', tref, dt(-20 + i * 0.5), rid);
      documentCode('receipt', 'payment', pid);
      documentCode('badge', 'registration', rid);
    }
  });

  // ---------- 2. Séminaire passé (clôturé) : programme, présences, attestations ----------
  const sem = Number(run(`INSERT INTO events (slug, type, title, organizer_id, unit_id, start_date, end_date, venue, room_code, objectives, description, budget_requested, budget_allocated,
    budget_code, status, cfp_open, cfp_deadline, review_deadline, notification_date, reviewers_per_submission, fee_presenter, fee_listener, fee_student, assignment_done,
    submitted_at, published_at, ended_at, created_at) VALUES (?, 'seminaire', ?, ?, ?, ?, ?, ?, 'SALLE-CONF', ?, ?, 350000, 300000, '21-13-02-MA', 'closed', ?, ?, ?, ?, 2, 3000, 1500, 0, 1, ?, ?, ?, ?)`,
  'seminaire-mathematiques-appliquees-2026', 'Séminaire de mathématiques appliquées — modélisation et calcul scientifique', U.lmaDirector, LMA, ymd(-20), ymd(-20),
  'Salle de conférences — Faculté des sciences', 'Présenter les travaux de modélisation du laboratoire LMA et favoriser les collaborations avec les équipes d’informatique.',
  'Une journée consacrée aux méthodes numériques, à l’optimisation et à la modélisation stochastique.', dt(-120), ymd(-75), ymd(-50), ymd(-45), dt(-110), dt(-100), dt(-19), dt(-125)).lastInsertRowid);
  const semTheme = Number(run('INSERT INTO themes (event_id, label) VALUES (?,?)', sem, 'Méthodes numériques et optimisation').lastInsertRowid);
  const semTheme2 = Number(run('INSERT INTO themes (event_id, label) VALUES (?,?)', sem, 'Modélisation stochastique').lastInsertRowid);
  for (const [uid, role] of [[U.reviewer2, 'president'], [teacherIds[14], 'reviewer'], [U.extUhp, 'reviewer']]) {
    run('INSERT INTO committee_members (event_id, user_id, role, external, invited_at, accepted_at) VALUES (?,?,?,?,?,?)', sem, uid, role, uid === U.extUhp ? 1 : 0, dt(-105), dt(-104));
  }
  const semPapers = [
    ['Schémas volumes finis pour les équations de transport', semTheme, teacherIds[15], '09:30–09:50'],
    ['Optimisation sous contraintes par méthodes de points intérieurs', semTheme, teacherIds[16], '09:50–10:10'],
    ['Processus de Lévy et modélisation des risques financiers', semTheme2, U.authorUhp, '10:25–10:45'],
    ['Simulation Monte-Carlo accélérée sur GPU', semTheme2, teacherIds[17], '10:45–11:05'],
  ];
  semPapers.forEach(([title, th, uid, slot], i) => {
    const a = user(uid);
    const sid = Number(run(`INSERT INTO submissions (number, event_id, theme_id, submitter_id, title, abstract, keywords, status, decision, decision_at, session_label, slot, created_at)
      VALUES (?,?,?,?,?,?,?, 'accepted', 'accepted', ?, ?, ?, ?)`, `R6-${String(sem).padStart(2, '0')}-${String(i + 1).padStart(3, '0')}`, sem, th, uid, title, ABSTRACT(title, 'modélisation, calcul scientifique'),
    'modélisation, calcul scientifique', dt(-45), th === semTheme ? 'Session 1 — Méthodes numériques et optimisation' : 'Session 2 — Modélisation stochastique', slot, dt(-80)).lastInsertRowid);
    run('INSERT INTO submission_authors (submission_id, position, full_name, email, institution_id, affiliation) VALUES (?,?,?,?,?,?)', sid, 1, `${a.first_name} ${a.last_name}`, a.email, a.institution_id,
      one('SELECT name FROM institutions WHERE id = ?', a.institution_id).name);
  });
  for (let i = 0; i < 16; i++) {
    const u = user(i < 10 ? teacherIds[18 + i] : studentIds[60 + i * 3]);
    const cat = i < 4 ? 'presenter' : i < 10 ? 'listener' : 'student';
    const fee = { presenter: 3000, listener: 1500, student: 0 }[cat];
    const rid = Number(run(`INSERT INTO registrations (reference, event_id, user_id, first_name, last_name, email, affiliation, category, fee, payment_status, transaction_ref, paid_at, present, checked_in_at, checked_in_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?, 'paid', ?, ?, ?, ?, ?, ?)`, `INS-SEMX${String(i + 1).padStart(4, '0')}`, sem, u.id, u.first_name, u.last_name, u.email, 'Université de démonstration', cat, fee,
    fee ? `TX-2026-SEMX${i + 1}` : 'GRATUIT', dt(-30), i < 13 ? 1 : 0, i < 13 ? dt(-20) : null, i < 13 ? U.ats : null, dt(-30)).lastInsertRowid);
    if (fee) {
      const pid = Number(run(`INSERT INTO payments (registration_id, transaction_ref, provider, amount, status, webhook_count, created_at, completed_at) VALUES (?,?, 'CIB', ?, 'succeeded', 1, ?, ?)`, rid, `TX-2026-SEMX${i + 1}`, fee, dt(-30), dt(-30)).lastInsertRowid);
      documentCode('receipt', 'payment', pid);
    }
    documentCode('badge', 'registration', rid);
    if (i < 13) documentCode('certificate', 'registration', rid);
  }
  for (const [a, who, at] of [['Proposition soumise (accusé de réception)', U.lmaDirector, dt(-110)], ['Avis favorable de la faculté (N2)', U.dean, dt(-106)], ['Validation du rectorat (N3) — publication', U.rector, dt(-100)], ['Manifestation terminée — 13 attestation(s) délivrée(s)', U.lmaDirector, dt(-19)]]) {
    run('INSERT INTO audit_log (entity, entity_id, action, actor_id, actor_label, created_at) VALUES (?,?,?,?,?,?)', 'event', sem, a, who, `${user(who).first_name} ${user(who).last_name}`, at);
  }
  run(`INSERT INTO validations (event_id, level, decision, opinion, author_id, created_at) VALUES (?, 'N2', 'approved', 'Avis favorable.', ?, ?)`, sem, U.dean, dt(-106));
  run(`INSERT INTO validations (event_id, level, decision, opinion, budget_allocated, budget_code, author_id, created_at) VALUES (?, 'N3', 'approved', 'Budget validé.', 300000, '21-13-02-MA', ?, ?)`, sem, U.rector, dt(-100));

  // ---------- 3. Workshop en attente d'avis de la faculté (N2) ----------
  const ws = Number(run(`INSERT INTO events (slug, type, title, organizer_id, unit_id, start_date, end_date, venue, room_code, objectives, description, budget_requested, status, cfp_open, cfp_deadline,
    review_deadline, notification_date, reviewers_per_submission, fee_presenter, fee_listener, fee_student, submitted_at, created_at)
    VALUES (?, 'workshop', ?, ?, ?, ?, ?, ?, 'SALLE-12', ?, ?, 180000, 'submitted', ?, ?, ?, ?, 2, 2500, 1500, 500, ?, ?)`,
  'workshop-cybersecurite-systemes-embarques', 'Workshop sur la cybersécurité des systèmes embarqués', U.teacher, D1, ymd(80), ymd(80), 'Salle 12 — Bloc pédagogique',
  'Sensibiliser les doctorants aux vulnérabilités matérielles et logicielles des objets connectés, et présenter des travaux pratiques encadrés.',
  'Un atelier pratique d’une journée autour de l’analyse de firmware et des attaques par canaux auxiliaires.', ymd(10), ymd(50), ymd(60), ymd(65), dt(-2), dt(-5)).lastInsertRowid);
  run('INSERT INTO themes (event_id, label) VALUES (?,?)', ws, 'Sécurité du firmware');
  run('INSERT INTO themes (event_id, label) VALUES (?,?)', ws, 'Attaques par canaux auxiliaires');
  audit('event', ws, 'Proposition soumise (accusé de réception)', user(U.teacher));
  run(`INSERT INTO notifications (user_id, email, subject, body, link) VALUES (?,?,?,?,?)`, U.dean, user(U.dean).email, 'Avis requis — Workshop sur la cybersécurité des systèmes embarqués',
    'Une nouvelle proposition de manifestation attend votre avis motivé.', `/dashboard/events/${ws}`);

  const counts = {
    students: one(`SELECT COUNT(*) AS n FROM users WHERE role = 'student'`).n,
    staff: one(`SELECT COUNT(*) AS n FROM users WHERE role != 'student'`).n,
    submissions: one('SELECT COUNT(*) AS n FROM submissions WHERE event_id = ?', conf).n,
    registrations: one('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ?', conf).n,
  };
  if (!quiet) {
    console.log('Base de démonstration créée :', counts);
    console.log(`Mot de passe de tous les comptes de démo : ${DEMO_PASSWORD}`);
    console.log('Exemples de matricules :', all(`SELECT login FROM users WHERE role = 'student' LIMIT 3`).map((x) => x.login).join(', '));
  }
  return { U, conf, sem, ws, inst, counts };
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seed().catch((e) => { console.error(e); process.exit(1); });
}
