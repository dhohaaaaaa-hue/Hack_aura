// Scénario de démo imposé, rejoué de bout en bout contre l'API réelle.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'r6-test-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.UPLOAD_DIR = path.join(tmp, 'uploads');
process.env.PORT = String(4100 + Math.floor(Math.random() * 500));
process.env.BASE_URL = `http://127.0.0.1:${process.env.PORT}`;

const { seed } = await import('../src/seed.js');
const { createApp } = await import('../src/app.js');
const { signWebhook } = await import('../src/services/security.js');
const { one } = await import('../src/db.js');

const BASE = process.env.BASE_URL;
let server; let ids;

before(async () => {
  ids = await seed({ file: process.env.DB_FILE, quiet: true });
  server = createApp().listen(Number(process.env.PORT));
  await new Promise((r) => server.once('listening', r));
});
after(() => { server?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Petit client HTTP avec cookie de session */
function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const opts = { method, headers: { ...headers, ...(cookie ? { cookie } : {}) }, redirect: 'manual' };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, json, text };
  };
  return {
    login: (login) => call('POST', '/api/auth/login', { login, password: 'demo1234' }),
    get: (u) => call('GET', u), post: (u, b, h) => call('POST', u, b ?? {}, h), put: (u, b) => call('PUT', u, b),
  };
}
const day = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
const pdf = () => new Blob([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')], { type: 'application/pdf' });

test('login unique : matricule étudiant (année + 8 chiffres) ou e-mail', async () => {
  const c = client();
  assert.equal((await c.login('202348291037')).status, 200);
  assert.equal((await c.login('k.benali@univ-demo.dz')).status, 200);
  assert.equal((await c.login('2023482910')).status, 400); // format invalide
  const student = one(`SELECT login FROM users WHERE role = 'student' AND login != '202348291037' LIMIT 1`).login;
  assert.match(student, /^20\d{2}\d{8}$/);
});

test('scénario imposé de bout en bout', async (t) => {
  const director = client(); await director.login('k.benali@univ-demo.dz');
  const dean = client(); await dean.login('r.bouzid@univ-demo.dz');
  const rector = client(); await rector.login('l.amrani@univ-demo.dz');
  const president = client(); await president.login('a.haddad@univ-demo.dz');
  const author = client(); await author.login('s.laurent@ims-demo.org');
  const internalAuthor = client(); await internalAuthor.login('y.mansouri@univ-demo.dz');
  const ats = client(); await ats.login('s.kaci@univ-demo.dz');
  const student = client(); await student.login('202348291037');

  let eventId; let slug;
  await t.test('un directeur de labo propose une journée d’étude', async () => {
    assert.equal((await student.post('/api/events', { title: 'Interdit aux étudiants' })).status, 403);
    const res = await director.post('/api/events', {
      type: 'journee', title: 'Journée d’étude sur les jumeaux numériques', start_date: day(40), end_date: day(40),
      venue: 'Salle de conférences', room_code: 'SALLE-12', objectives: 'Faire le point sur les jumeaux numériques industriels et leurs usages.',
      description: 'Une journée d’étude.', budget_requested: 150000, cfp_open: day(-1), cfp_deadline: day(20), review_deadline: day(30),
      reviewers_per_submission: 2, fee_presenter: 3000, fee_listener: 2000, fee_student: 500, housing_quota: 2,
      themes: [{ label: 'Modélisation' }, { label: 'Industrie 4.0' }],
    });
    assert.equal(res.status, 201);
    eventId = res.json.event.id; slug = res.json.event.slug;
    assert.equal((await director.post(`/api/events/${eventId}/submit`)).status, 200);
  });

  await t.test('validation N2 puis N3 (ordre imposé, refus = retour avec motif)', async () => {
    assert.equal((await rector.post(`/api/events/${eventId}/validations`, { decision: 'approved', opinion: 'Avant N2 : interdit', budget_allocated: 1, budget_code: 'AB-12' })).status, 409);
    const rej = await dean.post(`/api/events/${eventId}/validations`, { decision: 'rejected', opinion: 'Préciser le programme prévisionnel.' });
    assert.equal(rej.json.event.status, 'returned');
    assert.equal((await director.post(`/api/events/${eventId}/submit`)).status, 200);
    assert.equal((await dean.post(`/api/events/${eventId}/validations`, { decision: 'approved', opinion: 'Avis favorable, ressources disponibles.' })).json.event.status, 'n2_approved');
    assert.equal((await author.get(`/e/${slug}`)).status, 404); // pas encore publiée
    assert.equal((await rector.post(`/api/events/${eventId}/validations`, { decision: 'approved', opinion: 'Budget accordé.' })).status, 422); // budget + code requis
    const ok = await rector.post(`/api/events/${eventId}/validations`, { decision: 'approved', opinion: 'Budget accordé.', budget_allocated: 120000, budget_code: '21-13-05' });
    assert.equal(ok.json.event.status, 'published');
  });

  await t.test('la page publique apparaît (sans connexion)', async () => {
    const res = await fetch(`${BASE}/e/${slug}`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /jumeaux numériques/);
  });

  await t.test('comité : membres internes et externe invité', async () => {
    for (const [login, role] of [['a.haddad@univ-demo.dz', 'president'], ['y.mansouri@univ-demo.dz', 'reviewer'], ['m.cherif@univ-demo.dz', 'reviewer'], ['m.taleb@uhp-demo.dz', 'reviewer'], ['f.saidi@crna-demo.dz', 'reviewer']]) {
      assert.equal((await director.post(`/api/events/${eventId}/committee`, { mode: 'internal', login, role })).status, 201);
    }
    const ext = await director.post(`/api/events/${eventId}/committee`, { mode: 'external', role: 'reviewer', first_name: 'Jean', last_name: 'Dupont', email: 'j.dupont@ext-demo.org', institution: 'Université externe de démo' });
    assert.equal(ext.status, 201);
    assert.match(ext.json.invite_link, /\/dashboard\/invitation\//);
    const token = ext.json.invite_link.split('/').pop();
    const guest = client();
    assert.equal((await guest.post(`/api/auth/invitation/${token}`, { password: 'motdepasse1' })).status, 200);
    assert.equal((await guest.get('/api/reviews/mine')).status, 200); // accède à son espace
  });

  let subId; let internalSubId;
  await t.test('un auteur externe soumet (numéro + accusé de réception)', async () => {
    const fd = new FormData();
    fd.set('title', 'Jumeaux numériques pour la maintenance prédictive');
    fd.set('abstract', 'Ce travail présente une architecture de jumeau numérique pour la maintenance prédictive des lignes de production, combinant simulation physique et apprentissage automatique, évaluée sur trois sites industriels avec des gains mesurables.');
    fd.set('keywords', 'jumeau numérique, maintenance, industrie');
    fd.set('theme_id', String(one('SELECT id FROM themes WHERE event_id = ? LIMIT 1', eventId).id));
    fd.set('authors', JSON.stringify([{ full_name: 'Sophie Laurent', email: 's.laurent@ims-demo.org', affiliation: 'Institut méditerranéen des sciences' }]));
    fd.set('file', pdf(), 'article.pdf');
    const res = await author.post(`/api/events/${eventId}/submissions`, fd);
    assert.equal(res.status, 201, res.text);
    assert.match(res.json.submission.number, /^R6-\d{2}-001$/);
    assert.match(res.json.ack, /^\/docs\/.+\.pdf$/);
    subId = res.json.submission.id;

    const fd2 = new FormData();
    for (const [k, v] of fd.entries()) if (k !== 'file') fd2.set(k, v);
    fd2.set('title', 'Jumeaux numériques et réseaux électriques');
    fd2.set('authors', JSON.stringify([{ full_name: 'Yacine Mansouri', email: 'y.mansouri@univ-demo.dz', affiliation: 'Université de démonstration' }]));
    fd2.set('file', pdf(), 'article.pdf');
    const r2 = await internalAuthor.post(`/api/events/${eventId}/submissions`, fd2);
    assert.equal(r2.status, 201, r2.text);
    internalSubId = r2.json.submission.id;
  });

  await t.test('assignation : 2 évaluateurs, aucun de la même institution, aucun auteur', async () => {
    assert.equal((await president.post(`/api/events/${eventId}/assign`, {})).status, 409); // appel encore ouvert
    const res = await president.post(`/api/events/${eventId}/assign`, { force: true });
    assert.equal(res.status, 200);
    for (const sid of [subId, internalSubId]) {
      const rows = (await import('../src/db.js')).all(`SELECT u.institution_id, u.id FROM reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.submission_id = ?`, sid);
      assert.equal(rows.length, 2);
      const authorsInst = (await import('../src/db.js')).all('SELECT institution_id FROM submission_authors WHERE submission_id = ?', sid).map((a) => a.institution_id);
      for (const r of rows) assert.ok(!authorsInst.includes(r.institution_id), 'conflit d’intérêt');
      assert.ok(!rows.some((r) => r.id === ids.U.reviewer && sid === internalSubId), 'un auteur ne s’évalue pas');
    }
  });

  await t.test('soumission refusée après la date limite', async () => {
    const fd = new FormData(); fd.set('title', 'Trop tard'); fd.set('file', pdf(), 'a.pdf');
    const res = await author.post(`/api/events/${eventId}/submissions`, fd);
    assert.equal(res.status, 403);
  });

  await t.test('double aveugle côté serveur', async () => {
    const reviewerIds = (await import('../src/db.js')).all('SELECT id, reviewer_id FROM reviews WHERE submission_id = ?', subId);
    for (const { id, reviewer_id } of reviewerIds) {
      const login = one('SELECT login FROM users WHERE id = ?', reviewer_id).login;
      const c = client();
      if (login === 'j.dupont@ext-demo.org') { const l = await c.post('/api/auth/login', { login, password: 'motdepasse1' }); assert.equal(l.status, 200); } else await c.login(login);
      const view = await c.get(`/api/reviews/${id}`);
      assert.equal(view.status, 200);
      const raw = JSON.stringify(view.json);
      assert.doesNotMatch(raw, /Laurent|Institut méditerranéen|ims-demo|submitter/i);
      assert.equal((await c.get(`/api/submissions/${subId}`)).status, 403);
      const mine = JSON.stringify((await c.get('/api/reviews/mine')).json);
      assert.doesNotMatch(mine, /Laurent|Institut méditerranéen/);
      const put = await c.put(`/api/reviews/${id}`, {
        scores: { originality: 16, rigor: 14, relevance: 18, clarity: 12 }, recommendation: 'accept',
        comment_authors: 'Travail solide, résultats convaincants et bien présentés.', comment_confidential: 'Avis interne : très bon papier.', submit: true,
      });
      assert.equal(put.status, 200);
      assert.equal(put.json.overall, 15.0); // 0.3*16 + 0.3*14 + 0.2*18 + 0.2*12
    }
  });

  await t.test('le président accepte ; rapport anonymisé pour l’auteur', async () => {
    assert.equal((await president.post(`/api/submissions/${subId}/decision`, { decision: 'accepted' })).status, 200);
    const view = await author.get(`/api/submissions/${subId}`);
    assert.equal(view.json.submission.status, 'accepted');
    const raw = JSON.stringify(view.json.submission.reviews);
    assert.equal(view.json.submission.reviews.length, 2);
    assert.doesNotMatch(raw, /reviewer|Avis interne|Mansouri|Cherif|Taleb|Saidi|Dupont/);
    assert.match(raw, /Évaluateur A/);
  });

  let ref;
  await t.test('inscription : 1er paiement échoue, le second réussit sans doublon', async () => {
    const participant = client();
    const reg = await participant.post(`/api/public/events/${slug}/registrations`, { first_name: 'Lina', last_name: 'Ouali', email: 'lina.ouali@example.org', category: 'listener' });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.registration.fee, 2000); // tarif selon la catégorie
    ref = reg.json.registration.reference;

    const pay1 = await participant.post('/api/payments/checkout', { reference: ref, provider: 'CIB' });
    const p1 = JSON.stringify({ transaction_ref: pay1.json.transaction_ref, status: 'failed' });
    const w1 = await participant.post('/api/payments/webhook', JSON.parse(p1), { 'X-Gateway-Signature': signWebhook(p1) });
    assert.equal(w1.json.payment_status, 'pending'); // reste « en attente de paiement »

    const again = await participant.post(`/api/public/events/${slug}/registrations`, { first_name: 'Lina', last_name: 'Ouali', email: 'lina.ouali@example.org', category: 'listener' });
    assert.equal(again.json.registration.reference, ref); // pas de doublon

    const pay2 = await participant.post('/api/payments/checkout', { reference: ref, provider: 'Dahabia' });
    const p2 = JSON.stringify({ transaction_ref: pay2.json.transaction_ref, status: 'succeeded' });
    const w2 = await participant.post('/api/payments/webhook', JSON.parse(p2), { 'X-Gateway-Signature': signWebhook(p2) });
    assert.equal(w2.json.payment_status, 'paid');
    const replay = await participant.post('/api/payments/webhook', JSON.parse(p2), { 'X-Gateway-Signature': signWebhook(p2) });
    assert.equal(replay.json.replay, true); // webhook idempotent
    assert.equal((await participant.post('/api/payments/webhook', JSON.parse(p2), { 'X-Gateway-Signature': 'faux' })).status, 401);
    assert.equal(one('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND email = ?', eventId, 'lina.ouali@example.org').n, 1);
    assert.equal((await participant.post('/api/payments/checkout', { reference: ref, provider: 'CIB' })).status, 409);

    const view = await participant.get(`/api/public/registrations/${ref}`);
    assert.ok(view.json.registration.documents.receipt && view.json.registration.documents.badge);
    const receipt = await fetch(BASE + view.json.registration.documents.receipt);
    assert.equal(receipt.headers.get('content-type'), 'application/pdf');
  });

  await t.test('badge scanné par l’ATS, attestation vérifiée par QR Code', async () => {
    const badgeCode = one(`SELECT d.code FROM documents d JOIN registrations r ON r.id = d.target_id WHERE d.type = 'badge' AND r.reference = ?`, ref).code;
    assert.equal((await student.post('/api/checkin', { code: badgeCode })).status, 403);
    const scan = await ats.post('/api/checkin', { code: badgeCode });
    assert.equal(scan.status, 200);
    assert.equal(scan.json.registration.payment_status, 'paid');
    assert.equal((await ats.post('/api/checkin', { code: badgeCode })).json.already, true);

    assert.equal((await director.post(`/api/events/${eventId}/close`)).status, 200);
    const certCode = one(`SELECT d.code FROM documents d JOIN registrations r ON r.id = d.target_id WHERE d.type = 'certificate' AND r.reference = ?`, ref).code;
    const verify = await fetch(`${BASE}/api/verify/${certCode}`).then((r) => r.json());
    assert.equal(verify.valid, true);
    assert.equal(verify.holder, 'Lina Ouali');
    const page = await fetch(`${BASE}/verify/${certCode}`).then((r) => r.text());
    assert.match(page, /authentique et valide/);
    const pdfRes = await fetch(`${BASE}/docs/${certCode}.pdf`);
    assert.equal(pdfRes.status, 200);
    assert.equal((await fetch(`${BASE}/api/verify/INCONNU123`)).status, 404);
  });
});

test('URL signée : un lien falsifié ou expiré est refusé', async () => {
  const { signFileUrl } = await import('../src/services/security.js');
  const url = signFileUrl('sub-1');
  assert.equal((await fetch(BASE + url)).status, 200);
  assert.equal((await fetch(BASE + url.replace(/sig=.{4}/, 'sig=AAAA'))).status, 403);
  assert.equal((await fetch(BASE + signFileUrl('sub-1', -10))).status, 403);
});
