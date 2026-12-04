import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { all, one, run, now } from '../db.js';
import { requireAuth, requireRole, ROLE_LABELS } from '../auth.js';
import { canManageEvent, canViewEvent, committeeRole } from '../rbac.js';
import { config } from '../config.js';
import { verifyFileSig } from '../services/security.js';
import { CRITERIA } from '../services/scoring.js';
import { eventStats, STATUS_LABELS } from '../services/events.js';
import {
  receiptPdf, badgePdf, certificatePdf, ackPdf, decisionReportPdf, proceedingsPdf, finalReportPdf,
} from '../services/pdf.js';
import { DECISION_LABELS } from './submissions.js';

// ---------- API diverses ----------
export const api = Router();

api.get('/institutions', (_req, res) => res.json({ institutions: all('SELECT id, code, name, city, internal FROM institutions ORDER BY internal DESC, name') }));
api.get('/units', (_req, res) => res.json({ units: all('SELECT * FROM units ORDER BY kind, name') }));

api.get('/notifications', requireAuth, (req, res) => {
  const items = all('SELECT id, subject, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100', req.user.id);
  res.json({ notifications: items, unread: items.filter((n) => !n.read_at).length });
});
api.post('/notifications/read', requireAuth, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : null;
  if (ids) run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',') || 'NULL'})`, now(), req.user.id, ...ids);
  else run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), req.user.id);
  res.json({ ok: true });
});

// Annuaire : base étudiants (matricule = année + 8 chiffres) et personnels (e-mail)
const DIRECTORY_ROLES = ['dept', 'dean', 'rector', 'ats', 'admin', 'lab_director', 'teacher'];
api.get('/directory/students', requireRole(...DIRECTORY_ROLES), (req, res) => {
  const q = `%${String(req.query.q || '').trim().toLowerCase()}%`;
  const year = req.query.year ? Number(req.query.year) : null;
  const level = req.query.level || null;
  const page = Math.max(1, Number(req.query.page) || 1);
  const where = `u.role = 'student' AND (lower(u.first_name || ' ' || u.last_name) LIKE ? OR u.login LIKE ? OR lower(u.email) LIKE ?)
                 AND (? IS NULL OR u.enrollment_year = ?) AND (? IS NULL OR u.level = ?)`;
  const params = [q, q, q, year, year, level, level];
  const total = one(`SELECT COUNT(*) AS n FROM users u WHERE ${where}`, ...params).n;
  const rows = all(`SELECT u.id, u.login AS matricule, u.first_name, u.last_name, u.email, u.enrollment_year, u.level, un.name AS department
                    FROM users u LEFT JOIN units un ON un.id = u.unit_id WHERE ${where}
                    ORDER BY u.enrollment_year DESC, u.last_name LIMIT 50 OFFSET ?`, ...params, (page - 1) * 50);
  const years = all(`SELECT enrollment_year AS year, COUNT(*) AS n FROM users WHERE role = 'student' GROUP BY enrollment_year ORDER BY year DESC`);
  res.json({ students: rows, total, page, pages: Math.ceil(total / 50), years });
});

api.get('/directory/staff', requireAuth, (req, res) => {
  if (req.user.role === 'student') return res.status(403).json({ error: 'Accès refusé' });
  const q = `%${String(req.query.q || '').trim().toLowerCase()}%`;
  const rows = all(`SELECT u.id, u.login AS email, u.title, u.first_name, u.last_name, u.role, i.name AS institution, un.name AS unit
                    FROM users u LEFT JOIN institutions i ON i.id = u.institution_id LEFT JOIN units un ON un.id = u.unit_id
                    WHERE u.role NOT IN ('student') AND (lower(u.first_name || ' ' || u.last_name) LIKE ? OR lower(u.login) LIKE ?)
                    ORDER BY u.role = 'external', u.last_name LIMIT 200`, q, q);
  res.json({ staff: rows.map((x) => ({ ...x, role_label: ROLE_LABELS[x.role] })) });
});

// Tableau de bord : synthèse adaptée au profil
api.get('/overview', requireAuth, (req, res) => {
  const u = req.user;
  const events = all('SELECT * FROM events ORDER BY COALESCE(start_date, created_at) DESC');
  const managed = events.filter((e) => canManageEvent(u, e));
  const visible = events.filter((e) => canViewEvent(u, e));
  const pendingValidation = u.role === 'dean' ? visible.filter((e) => e.status === 'submitted')
    : u.role === 'rector' ? visible.filter((e) => e.status === 'n2_approved') : [];
  const chairing = events.filter((e) => committeeRole(u, e.id) === 'president');
  const reviews = one(`SELECT COUNT(*) AS total, SUM(CASE WHEN submitted_at IS NULL THEN 1 ELSE 0 END) AS pending FROM reviews WHERE reviewer_id = ?`, u.id);
  const subs = one(`SELECT COUNT(*) AS total FROM submissions WHERE submitter_id = ? AND status != 'superseded'`, u.id);
  const regs = one('SELECT COUNT(*) AS total FROM registrations WHERE user_id = ? OR email = ?', u.id, (u.email || '').toLowerCase());
  const pick = (e) => ({ id: e.id, title: e.title, status: e.status, status_label: STATUS_LABELS[e.status], start_date: e.start_date, slug: e.slug, type: e.type });
  const global = ['dean', 'rector', 'dept', 'ats', 'admin'].includes(u.role) ? {
    events_total: visible.length,
    events_by_status: Object.fromEntries(Object.keys(STATUS_LABELS).map((k) => [k, visible.filter((e) => e.status === k).length])),
    budget_allocated: visible.reduce((s, e) => s + (e.budget_allocated || 0), 0),
    budget_requested: visible.reduce((s, e) => s + (e.budget_requested || 0), 0),
    students: one(`SELECT COUNT(*) AS n FROM users WHERE role = 'student'`).n,
    staff: one(`SELECT COUNT(*) AS n FROM users WHERE role IN ('teacher','lab_director')`).n,
  } : null;
  res.json({
    managed: managed.map((e) => ({ ...pick(e), stats: eventStats(e.id) })),
    pending_validation: pendingValidation.map(pick),
    chairing: chairing.map((e) => ({ ...pick(e), stats: eventStats(e.id) })),
    reviews: { total: reviews.total || 0, pending: reviews.pending || 0 },
    submissions: subs.total, registrations: regs.total,
    upcoming: events.filter((e) => e.status === 'published').map(pick),
    global,
  });
});

// ---------- Fichiers servis par URL signée et temporaire ----------
export const files = Router();
files.get('/:key', async (req, res) => {
  const { key } = req.params;
  if (!verifyFileSig(key, req.query.exp, req.query.sig)) return res.status(403).send('Lien expiré ou invalide');
  const [kind, idStr] = key.split('-');
  const s = one('SELECT * FROM submissions WHERE id = ?', Number(idStr));
  if (!s) return res.status(404).send('Introuvable');
  res.setHeader('Cache-Control', 'private, no-store');
  if (kind === 'report') {
    const rootId = s.parent_id ?? s.id;
    const ev = one('SELECT * FROM events WHERE id = ?', s.event_id);
    const reviews = all('SELECT anon_label, scores, overall, comment_authors FROM reviews WHERE submission_id = ? AND submitted_at IS NOT NULL ORDER BY anon_label', rootId);
    const buf = await decisionReportPdf({ sub: s, ev, reviews, criteria: CRITERIA, decisionLabel: DECISION_LABELS[s.decision] ?? 'En attente' });
    res.type('pdf').setHeader('Content-Disposition', `inline; filename="rapport-${s.number}.pdf"`);
    return res.send(buf);
  }
  const file = kind === 'final' ? s.final_file_path : s.file_path;
  if (!file) return res.status(404).send('Introuvable');
  const full = path.join(config.uploadDir, path.basename(file));
  if (!fs.existsSync(full)) return res.status(404).send('Fichier absent');
  // Le nom de fichier d'origine n'est pas renvoyé (il pourrait identifier l'auteur)
  res.type('pdf').setHeader('Content-Disposition', `inline; filename="${s.number}.pdf"`);
  fs.createReadStream(full).pipe(res);
});

// ---------- Documents générés (accès par code de vérification) ----------
export const docs = Router();
docs.get('/:code.pdf', async (req, res) => {
  const doc = one('SELECT * FROM documents WHERE code = ?', req.params.code.toUpperCase());
  if (!doc) return res.status(404).send('Document introuvable');
  let buf; let name = doc.type;
  try {
    switch (doc.type) {
      case 'receipt': {
        const payment = one('SELECT * FROM payments WHERE id = ?', doc.target_id);
        const reg = one('SELECT * FROM registrations WHERE id = ?', payment.registration_id);
        if (payment.status !== 'succeeded') return res.status(409).send('Paiement non confirmé');
        buf = await receiptPdf({ reg, ev: one('SELECT * FROM events WHERE id = ?', reg.event_id), payment, code: doc.code });
        name = `recu-${reg.reference}`; break;
      }
      case 'badge': {
        const reg = one('SELECT * FROM registrations WHERE id = ?', doc.target_id);
        if (reg.payment_status !== 'paid') return res.status(409).send('Paiement non confirmé');
        buf = await badgePdf({ reg, ev: one('SELECT * FROM events WHERE id = ?', reg.event_id), code: doc.code });
        name = `badge-${reg.reference}`; break;
      }
      case 'certificate': {
        const reg = one('SELECT * FROM registrations WHERE id = ?', doc.target_id);
        const ev = one('SELECT * FROM events WHERE id = ?', reg.event_id);
        if (!reg.present || !['closed', 'archived'].includes(ev.status)) return res.status(409).send('Attestation non encore délivrée');
        const org = one('SELECT title, first_name, last_name FROM users WHERE id = ?', ev.organizer_id);
        buf = await certificatePdf({ reg, ev, code: doc.code, organizer: `${org.title ?? ''} ${org.first_name} ${org.last_name}`.trim() });
        name = `attestation-${reg.reference}`; break;
      }
      case 'ack': {
        const sub = one('SELECT * FROM submissions WHERE id = ?', doc.target_id);
        const authors = all('SELECT full_name, affiliation FROM submission_authors WHERE submission_id = ? ORDER BY position', sub.id);
        buf = await ackPdf({ sub, ev: one('SELECT * FROM events WHERE id = ?', sub.event_id), authors, code: doc.code });
        name = `accuse-${sub.number}`; break;
      }
      case 'proceedings': {
        const ev = one('SELECT * FROM events WHERE id = ?', doc.target_id);
        const papers = all(`SELECT s.id, s.number, s.title, s.abstract, s.keywords, t.label AS theme,
                                   (SELECT group_concat(full_name || ' (' || affiliation || ')', ', ') FROM submission_authors a WHERE a.submission_id = s.id) AS authors
                            FROM submissions s LEFT JOIN themes t ON t.id = s.theme_id WHERE s.event_id = ? AND s.status IN ('accepted','final')
                            ORDER BY s.session_label, s.slot, s.number`, ev.id);
        buf = await proceedingsPdf({ ev, papers });
        name = `actes-${ev.slug}`; break;
      }
      case 'report': {
        const ev = one('SELECT * FROM events WHERE id = ?', doc.target_id);
        const u = req.user;
        if (!u || !(['dean', 'rector', 'admin'].includes(u.role) || canManageEvent(u, ev))) return res.status(403).send('Rapport réservé à la faculté, au rectorat et aux organisateurs');
        buf = await finalReportPdf({ ev, stats: eventStats(ev.id) });
        name = `rapport-final-${ev.slug}`; break;
      }
      default: return res.status(404).send('Type inconnu');
    }
  } catch (e) {
    console.error(e);
    return res.status(500).send('Erreur de génération');
  }
  res.type('pdf').setHeader('Content-Disposition', `inline; filename="${name}.pdf"`);
  res.send(buf);
});

