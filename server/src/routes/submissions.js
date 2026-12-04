import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { all, one, run, tx, now } from '../db.js';
import { requireAuth } from '../auth.js';
import { canChairEvent, committeeRole } from '../rbac.js';
import { config } from '../config.js';
import { audit, history } from '../services/audit.js';
import { notify } from '../services/notify.js';
import { signFileUrl, randomCode } from '../services/security.js';
import { CRITERIA, validateScores, overallScore } from '../services/scoring.js';
import { cfpState } from '../services/events.js';
import { documentCode, docLink } from '../services/documents.js';
import { findOrCreateInstitution } from './auth.js';

fs.mkdirSync(config.uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, _file, cb) => cb(null, `${Date.now()}-${randomCode(8)}.pdf`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === 'application/pdf' && /\.pdf$/i.test(file.originalname);
    cb(ok ? null : Object.assign(new Error('Seuls les fichiers PDF sont acceptés'), { status: 400 }), ok);
  },
});

export const DECISION_LABELS = {
  accepted: 'Acceptée', rejected: 'Refusée', minor_revision: 'Révision mineure demandée',
};
export const SUBMISSION_STATUS = {
  submitted: 'Reçue', under_review: 'En évaluation', reviewed: 'Évaluée', accepted: 'Acceptée', rejected: 'Refusée',
  minor_revision: 'Révision mineure', revised: 'Version révisée déposée', superseded: 'Remplacée', final: 'Version finale déposée',
};

const r = Router();
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });
const rootId = (s) => s.parent_id ?? s.id;

function parseAuthors(raw) {
  let list;
  try { list = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
  if (!Array.isArray(list) || !list.length) return null;
  const clean = list.map((a) => ({
    full_name: String(a.full_name || '').trim(),
    email: String(a.email || '').trim().toLowerCase(),
    affiliation: String(a.affiliation || '').trim(),
  }));
  return clean.every((a) => a.full_name.length >= 3 && a.affiliation.length >= 2) ? clean : null;
}

// CO-02 — soumission en ligne (refusée après la date limite, CO-01)
r.post('/events/:id/submissions', requireAuth, upload.single('file'), (req, res) => {
  const cleanup = () => req.file && fs.unlink(req.file.path, () => {});
  const ev = one('SELECT * FROM events WHERE id = ?', Number(req.params.id));
  if (!ev) { cleanup(); return fail(res, 404, 'Manifestation introuvable'); }
  const state = cfpState(ev);
  if (state !== 'open') {
    cleanup();
    return fail(res, 403, state === 'closed' ? "La date limite de soumission est dépassée : l'appel est clos." : "L'appel à communications n'est pas ouvert.");
  }
  const { title, abstract, keywords, theme_id } = req.body || {};
  const authors = parseAuthors(req.body?.authors);
  const fields = {};
  if (!title || title.trim().length < 10) fields.title = 'Titre requis (10 caractères minimum)';
  if (!abstract || abstract.trim().split(/\s+/).length < 30) fields.abstract = 'Résumé requis (30 mots minimum)';
  if (!keywords || keywords.split(/[,;]/).filter((k) => k.trim()).length < 2) fields.keywords = 'Au moins 2 mots-clés';
  if (!one('SELECT 1 FROM themes WHERE id = ? AND event_id = ?', Number(theme_id), ev.id)) fields.theme_id = 'Thème requis';
  if (!authors) fields.authors = 'Chaque auteur doit avoir un nom et une affiliation';
  if (!req.file) fields.file = 'Article complet (PDF) requis';
  if (Object.keys(fields).length) { cleanup(); return fail(res, 422, 'Formulaire incomplet', { fields }); }

  const sub = tx(() => {
    const seq = one('SELECT COUNT(*) AS n FROM submissions WHERE event_id = ? AND parent_id IS NULL', ev.id).n + 1;
    const number = `R6-${String(ev.id).padStart(2, '0')}-${String(seq).padStart(3, '0')}`;
    const info = run(`INSERT INTO submissions (number, event_id, theme_id, submitter_id, title, abstract, keywords, file_path, file_name)
                      VALUES (?,?,?,?,?,?,?,?,?)`, number, ev.id, Number(theme_id), req.user.id, title.trim(), abstract.trim(),
    keywords.trim(), path.basename(req.file.path), req.file.originalname);
    const id = Number(info.lastInsertRowid);
    authors.forEach((a, i) => {
      const inst = findOrCreateInstitution(a.affiliation);
      run('INSERT INTO submission_authors (submission_id, position, full_name, email, institution_id, affiliation) VALUES (?,?,?,?,?,?)',
        id, i + 1, a.full_name, a.email || null, inst.id, inst.name);
    });
    return one('SELECT * FROM submissions WHERE id = ?', id);
  });
  audit('submission', sub.id, `Soumission reçue (${sub.number})`, req.user);
  const ack = documentCode('ack', 'submission', sub.id);
  notify(req.user, `Accusé de réception ${sub.number} — ${ev.title}`,
    `Votre soumission « ${sub.title} » a bien été reçue sous le numéro ${sub.number}.\nAccusé de réception : ${docLink(ack)}`, `/dashboard/submissions/${sub.id}`);
  res.status(201).json({ submission: { id: sub.id, number: sub.number, created_at: sub.created_at }, ack: docLink(ack) });
});

// Espace auteur : mes soumissions
r.get('/submissions/mine', requireAuth, (req, res) => {
  const subs = all(`SELECT s.id, s.number, s.title, s.status, s.version, s.created_at, s.decision, s.parent_id, e.title AS event_title, e.id AS event_id
                    FROM submissions s JOIN events e ON e.id = s.event_id WHERE s.submitter_id = ? AND s.status != 'superseded'
                    ORDER BY s.created_at DESC`, req.user.id);
  res.json({ submissions: subs.map((s) => ({ ...s, status_label: SUBMISSION_STATUS[s.status] })) });
});

/** Timeline W2 */
function submissionTimeline(s) {
  const root = rootId(s);
  const log = history('submission', root).concat(s.id !== root ? history('submission', s.id) : []);
  const has = (re) => log.find((l) => re.test(l.action))?.created_at ?? null;
  const rank = { submitted: 0, under_review: 1, reviewed: 2, minor_revision: 3, revised: 3, accepted: 3, rejected: 3, final: 4 };
  const i = rank[s.status] ?? 0;
  const st = (n) => (i > n ? 'done' : i === n ? 'current' : 'upcoming');
  return {
    steps: [
      { key: 'submit', label: 'Soumission et accusé de réception', state: 'done', at: has(/Soumission reçue/) },
      { key: 'assign', label: 'Assignation des évaluateurs', state: st(1) === 'upcoming' ? 'upcoming' : 'done', at: has(/assign/i) },
      { key: 'review', label: 'Évaluation en double aveugle', state: i >= 2 || ['accepted', 'rejected', 'minor_revision', 'revised', 'final'].includes(s.status) ? 'done' : i === 1 ? 'current' : 'upcoming' },
      { key: 'decision', label: 'Décision du comité', state: i >= 3 ? 'done' : i === 2 ? 'current' : 'upcoming', at: s.decision_at, note: s.decision ? DECISION_LABELS[s.decision] : null },
      { key: 'final', label: s.status === 'minor_revision' || s.status === 'revised' ? 'Dépôt de la version révisée' : 'Version finale', state: s.status === 'final' || s.status === 'revised' ? 'done' : s.status === 'accepted' || s.status === 'minor_revision' ? 'current' : 'upcoming' },
    ],
    log,
  };
}

// Vue d'une soumission — la réponse dépend du rôle (contrôle côté serveur, CO-04)
r.get('/submissions/:id', requireAuth, (req, res) => {
  const s = one(`SELECT s.*, t.label AS theme, e.title AS event_title, e.organizer_id, e.unit_id FROM submissions s
                 JOIN events e ON e.id = s.event_id LEFT JOIN themes t ON t.id = s.theme_id WHERE s.id = ?`, Number(req.params.id));
  if (!s) return fail(res, 404, 'Soumission introuvable');
  const ev = one('SELECT * FROM events WHERE id = ?', s.event_id);
  const isChair = canChairEvent(req.user, ev);
  const isAuthor = s.submitter_id === req.user.id;
  if (!isChair && !isAuthor) {
    // Un évaluateur passe par /reviews/:id (vue anonymisée) : jamais par cette route
    return fail(res, 403, 'Accès refusé');
  }
  const authors = all('SELECT position, full_name, email, affiliation FROM submission_authors WHERE submission_id = ? ORDER BY position', s.id);
  const versions = all(`SELECT id, number, version, status, created_at FROM submissions WHERE id = ? OR parent_id = ? ORDER BY version`, rootId(s), rootId(s));
  const base = {
    id: s.id, number: s.number, event_id: s.event_id, event_title: s.event_title, theme: s.theme, title: s.title, abstract: s.abstract,
    keywords: s.keywords, version: s.version, status: s.status, status_label: SUBMISSION_STATUS[s.status], decision: s.decision,
    decision_label: s.decision ? DECISION_LABELS[s.decision] : null, decision_at: s.decision_at, created_at: s.created_at,
    file_url: s.file_path ? signFileUrl(`sub-${s.id}`) : null, final_file_url: s.final_file_path ? signFileUrl(`final-${s.id}`) : null,
    authors, versions, ack: docLink(documentCode('ack', 'submission', rootId(s))), timeline: submissionTimeline(s),
  };
  const reviews = all('SELECT * FROM reviews WHERE submission_id = ? ORDER BY anon_label', rootId(s));
  if (isChair) {
    base.reviews = reviews.map((x) => {
      const u = one(`SELECT u.first_name || ' ' || u.last_name AS name, i.name AS inst FROM users u LEFT JOIN institutions i ON i.id = u.institution_id WHERE u.id = ?`, x.reviewer_id);
      return { id: x.id, anon_label: x.anon_label, reviewer: u.name, reviewer_institution: u.inst, scores: JSON.parse(x.scores || 'null'), overall: x.overall,
        recommendation: x.recommendation, comment_authors: x.comment_authors, comment_confidential: x.comment_confidential, submitted_at: x.submitted_at, reminders: x.reminders };
    });
    base.can_decide = true;
  } else if (s.decision || ['accepted', 'rejected', 'minor_revision', 'revised', 'final'].includes(s.status)) {
    // Rapport anonymisé : aucune identité, aucun commentaire confidentiel
    base.reviews = reviews.filter((x) => x.submitted_at).map((x) => ({
      anon_label: x.anon_label, scores: JSON.parse(x.scores || 'null'), overall: x.overall, comment_authors: x.comment_authors,
    }));
    base.report_url = signFileUrl(`report-${s.id}`);
  }
  base.criteria = CRITERIA;
  res.json({ submission: base });
});

// CO-06 — décision du président (ou de l'organisateur) ; CO-07 notification + rapport anonymisé
r.post('/submissions/:id/decision', requireAuth, (req, res) => {
  const s = one('SELECT * FROM submissions WHERE id = ?', Number(req.params.id));
  if (!s) return fail(res, 404, 'Soumission introuvable');
  const ev = one('SELECT * FROM events WHERE id = ?', s.event_id);
  if (!canChairEvent(req.user, ev)) return fail(res, 403, 'Seul le président du comité ou l’organisateur décide');
  const { decision, force } = req.body || {};
  if (!DECISION_LABELS[decision]) return fail(res, 400, 'Décision invalide');
  if (!['under_review', 'reviewed', 'revised', 'submitted'].includes(s.status)) return fail(res, 409, 'Une décision a déjà été prise');
  if (s.status === 'revised' && decision === 'minor_revision') return fail(res, 409, 'Version révisée : acceptez ou refusez');
  const pending = one('SELECT COUNT(*) AS n FROM reviews WHERE submission_id = ? AND submitted_at IS NULL', rootId(s)).n;
  const total = one('SELECT COUNT(*) AS n FROM reviews WHERE submission_id = ?', rootId(s)).n;
  if ((pending > 0 || total === 0) && !force && s.status !== 'revised') return fail(res, 409, `${pending || 'Aucune'} évaluation(s) en attente`, { pending });
  const ts = now();
  run('UPDATE submissions SET status = ?, decision = ?, decision_at = ? WHERE id = ?', decision, decision, ts, s.id);
  audit('submission', rootId(s), `Décision : ${DECISION_LABELS[decision]}${s.version > 1 ? ` (version ${s.version})` : ''}`, req.user);
  const author = one('SELECT * FROM users WHERE id = ?', s.submitter_id);
  notify(author, `Décision ${s.number} — ${DECISION_LABELS[decision]}`,
    `Bonjour ${author.first_name},\n\nLe comité scientifique de « ${ev.title} » a rendu sa décision pour « ${s.title} » : ${DECISION_LABELS[decision]}.\nLe rapport d'évaluation anonymisé est disponible dans votre espace.`
      + (decision === 'minor_revision' ? '\nVous pouvez déposer la version révisée depuis votre espace.' : ''),
    `/dashboard/submissions/${s.id}`);
  res.json({ ok: true, status: decision });
});

// CO-08 (bonus) — dépôt de la version révisée, liée à la soumission d'origine
r.post('/submissions/:id/revision', requireAuth, upload.single('file'), (req, res) => {
  const s = one('SELECT * FROM submissions WHERE id = ?', Number(req.params.id));
  const cleanup = () => req.file && fs.unlink(req.file.path, () => {});
  if (!s || s.submitter_id !== req.user.id) { cleanup(); return fail(res, 404, 'Soumission introuvable'); }
  if (s.status !== 'minor_revision') { cleanup(); return fail(res, 409, 'Aucune révision demandée'); }
  if (!req.file) return fail(res, 422, 'Version révisée (PDF) requise', { fields: { file: 'PDF requis' } });
  const root = one('SELECT * FROM submissions WHERE id = ?', rootId(s));
  const id = tx(() => {
    const v = s.version + 1;
    const info = run(`INSERT INTO submissions (number, event_id, theme_id, submitter_id, title, abstract, keywords, file_path, file_name, version, parent_id, status)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?, 'revised')`, `${root.number}-v${v}`, s.event_id, s.theme_id, s.submitter_id,
    (req.body.title || s.title).trim(), (req.body.abstract || s.abstract).trim(), (req.body.keywords || s.keywords).trim(),
    path.basename(req.file.path), req.file.originalname, v, root.id);
    const nid = Number(info.lastInsertRowid);
    run(`INSERT INTO submission_authors (submission_id, position, full_name, email, institution_id, affiliation)
         SELECT ?, position, full_name, email, institution_id, affiliation FROM submission_authors WHERE submission_id = ?`, nid, s.id);
    run(`UPDATE submissions SET status = 'superseded' WHERE id = ?`, s.id);
    return nid;
  });
  audit('submission', root.id, `Version révisée déposée (v${s.version + 1})`, req.user);
  const ev = one('SELECT * FROM events WHERE id = ?', s.event_id);
  const chair = one(`SELECT u.* FROM committee_members c JOIN users u ON u.id = c.user_id WHERE c.event_id = ? AND c.role = 'president'`, ev.id)
    ?? one('SELECT * FROM users WHERE id = ?', ev.organizer_id);
  notify(chair, `Version révisée — ${root.number}`, `L'auteur a déposé la version révisée de « ${s.title} ».`, `/dashboard/events/${ev.id}/evaluation`);
  res.status(201).json({ id });
});

// W4.1 (bonus) — version finale d'une communication acceptée
r.post('/submissions/:id/final', requireAuth, upload.single('file'), (req, res) => {
  const s = one('SELECT * FROM submissions WHERE id = ?', Number(req.params.id));
  if (!s || s.submitter_id !== req.user.id) return fail(res, 404, 'Soumission introuvable');
  if (!['accepted', 'final'].includes(s.status)) return fail(res, 409, 'Réservé aux communications acceptées');
  if (!req.file) return fail(res, 422, 'PDF requis', { fields: { file: 'PDF requis' } });
  run(`UPDATE submissions SET final_file_path = ?, status = 'final' WHERE id = ?`, path.basename(req.file.path), s.id);
  audit('submission', rootId(s), 'Version finale déposée', req.user);
  res.json({ ok: true });
});

// ---------- Évaluations (vue évaluateur, double aveugle) ----------
r.get('/criteria', requireAuth, (_req, res) => res.json({ criteria: CRITERIA }));

r.get('/reviews/mine', requireAuth, (req, res) => {
  const rows = all(`SELECT r.id, r.anon_label, r.overall, r.recommendation, r.submitted_at, r.assigned_at, s.title, s.status AS submission_status,
                           s.number, t.label AS theme, e.title AS event_title, e.id AS event_id, e.review_deadline
                    FROM reviews r JOIN submissions s ON s.id = r.submission_id JOIN events e ON e.id = s.event_id
                    LEFT JOIN themes t ON t.id = s.theme_id WHERE r.reviewer_id = ? ORDER BY r.submitted_at IS NOT NULL, e.review_deadline, s.number`, req.user.id);
  // Le numéro reste visible (non identifiant) ; aucune donnée auteur.
  res.json({ reviews: rows });
});

/** Vue anonymisée de la soumission pour l'évaluateur (CO-04) — liste blanche de champs. */
export function blindSubmission(s) {
  const latest = one(`SELECT * FROM submissions WHERE (id = ? OR parent_id = ?) AND status != 'superseded' ORDER BY version DESC LIMIT 1`, s.id, s.id) ?? s;
  return {
    number: s.number, title: latest.title, abstract: latest.abstract, keywords: latest.keywords, version: latest.version,
    theme: one('SELECT label FROM themes WHERE id = ?', s.theme_id)?.label ?? null,
    file_url: latest.file_path ? signFileUrl(`sub-${latest.id}`) : null,
  };
}

r.get('/reviews/:id', requireAuth, (req, res) => {
  const rv = one('SELECT * FROM reviews WHERE id = ?', Number(req.params.id));
  if (!rv || rv.reviewer_id !== req.user.id) return fail(res, 404, 'Évaluation introuvable');
  const s = one('SELECT * FROM submissions WHERE id = ?', rv.submission_id);
  const ev = one('SELECT id, title, review_deadline FROM events WHERE id = ?', s.event_id);
  const latest = one(`SELECT status FROM submissions WHERE (id = ? OR parent_id = ?) ORDER BY version DESC LIMIT 1`, s.id, s.id);
  res.json({
    review: {
      id: rv.id, anon_label: rv.anon_label, scores: JSON.parse(rv.scores || 'null'), overall: rv.overall, recommendation: rv.recommendation,
      comment_authors: rv.comment_authors, comment_confidential: rv.comment_confidential, submitted_at: rv.submitted_at,
      locked: ['accepted', 'rejected', 'minor_revision', 'revised', 'final'].includes(latest.status),
    },
    submission: blindSubmission(s), event: ev, criteria: CRITERIA,
  });
});

// CO-05 — notation pondérée ; note globale calculée côté serveur
r.put('/reviews/:id', requireAuth, (req, res) => {
  const rv = one('SELECT * FROM reviews WHERE id = ?', Number(req.params.id));
  if (!rv || rv.reviewer_id !== req.user.id) return fail(res, 404, 'Évaluation introuvable');
  const s = one('SELECT * FROM submissions WHERE id = ?', rv.submission_id);
  const latest = one(`SELECT status FROM submissions WHERE (id = ? OR parent_id = ?) ORDER BY version DESC LIMIT 1`, s.id, s.id);
  if (['accepted', 'rejected', 'minor_revision', 'revised', 'final'].includes(latest.status)) return fail(res, 409, 'La décision a été rendue : évaluation verrouillée');
  const { scores, recommendation, comment_authors, comment_confidential, submit } = req.body || {};
  const fields = {};
  const scoreErr = validateScores(scores);
  if (submit) {
    if (scoreErr) fields.scores = scoreErr;
    if (!['accept', 'minor_revision', 'reject'].includes(recommendation)) fields.recommendation = 'Recommandation requise';
    if (!comment_authors || comment_authors.trim().length < 20) fields.comment_authors = 'Commentaire aux auteurs requis (20 caractères minimum)';
    if (Object.keys(fields).length) return fail(res, 422, 'Évaluation incomplète', { fields });
  }
  const overall = scoreErr ? null : overallScore(scores);
  const ts = submit ? (rv.submitted_at ?? now()) : rv.submitted_at;
  run(`UPDATE reviews SET scores = ?, overall = ?, recommendation = ?, comment_authors = ?, comment_confidential = ?, submitted_at = ? WHERE id = ?`,
    scores ? JSON.stringify(scores) : null, overall, recommendation || null, comment_authors || null, comment_confidential || null, ts, rv.id);
  if (submit && !rv.submitted_at) {
    audit('submission', s.id, `Évaluation remise (${rv.anon_label})`, null);
    const remaining = one('SELECT COUNT(*) AS n FROM reviews WHERE submission_id = ? AND submitted_at IS NULL', s.id).n;
    if (remaining === 0 && s.status === 'under_review') run(`UPDATE submissions SET status = 'reviewed' WHERE id = ?`, s.id);
  }
  res.json({ overall, submitted_at: ts });
});

// Relance individuelle d'un évaluateur en retard
r.post('/reviews/:id/remind', requireAuth, (req, res) => {
  const rv = one('SELECT * FROM reviews WHERE id = ?', Number(req.params.id));
  if (!rv) return fail(res, 404, 'Évaluation introuvable');
  const s = one('SELECT * FROM submissions WHERE id = ?', rv.submission_id);
  const ev = one('SELECT * FROM events WHERE id = ?', s.event_id);
  if (!canChairEvent(req.user, ev)) return fail(res, 403, 'Accès refusé');
  if (rv.submitted_at) return fail(res, 409, 'Évaluation déjà remise');
  run('UPDATE reviews SET reminders = reminders + 1, last_reminder_at = ? WHERE id = ?', now(), rv.id);
  notify(one('SELECT * FROM users WHERE id = ?', rv.reviewer_id), `Relance — évaluation ${s.number}`,
    `Merci de remettre votre évaluation pour « ${ev.title} » avant le ${ev.review_deadline ?? 'plus vite possible'}.`, `/dashboard/reviews/${rv.id}`);
  audit('submission', s.id, `Relance de ${rv.anon_label}`, req.user);
  res.json({ ok: true });
});

// Rôle par événement : utile au tableau de bord
r.get('/events/:id/my-role', requireAuth, (req, res) => res.json({ role: committeeRole(req.user, Number(req.params.id)) }));

export default r;
