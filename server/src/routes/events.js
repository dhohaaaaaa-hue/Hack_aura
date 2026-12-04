import { Router } from 'express';
import { all, one, run, tx, now } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { canManageEvent, canViewEvent, canChairEvent, committeeRole, facultyOf, ORGANIZER_ROLES } from '../rbac.js';
import { audit } from '../services/audit.js';
import { notify } from '../services/notify.js';
import { assignReviewers } from '../services/assignment.js';
import { randomCode } from '../services/security.js';
import { documentCode, docLink } from '../services/documents.js';
import {
  EDITABLE_FIELDS, POST_PUBLISH_FIELDS, validateEvent, cfpState, eventTimeline, eventStats, themesOf,
  committeeOf, slugify, STATUS_LABELS, roomConflicts,
} from '../services/events.js';
import { findOrCreateInstitution } from './auth.js';
import { CATEGORY_LABELS } from '../services/pdf.js';
import { mockBib, mockAsjp } from './mocks.js';

const r = Router();
r.use(requireAuth);

const load = (id) => one('SELECT * FROM events WHERE id = ?', Number(id));
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });

function withEvent(check) {
  return (req, res, next) => {
    const ev = load(req.params.id);
    if (!ev) return fail(res, 404, 'Manifestation introuvable');
    if (check && !check(req.user, ev)) return fail(res, 403, 'Accès refusé');
    req.event = ev;
    next();
  };
}

function summary(ev, user) {
  const org = one('SELECT first_name, last_name, title FROM users WHERE id = ?', ev.organizer_id);
  const unit = ev.unit_id ? one('SELECT name FROM units WHERE id = ?', ev.unit_id) : null;
  return {
    ...ev,
    status_label: STATUS_LABELS[ev.status],
    organizer: org ? `${org.title ? org.title + ' ' : ''}${org.first_name} ${org.last_name}` : null,
    unit: unit?.name ?? null,
    cfp_state: cfpState(ev),
    my: {
      manage: canManageEvent(user, ev),
      view: canViewEvent(user, ev),
      chair: canChairEvent(user, ev),
      committee_role: committeeRole(user, ev.id),
      validate_n2: user.role === 'dean' && ev.status === 'submitted' && facultyOf(ev.unit_id) === facultyOf(user.unit_id),
      validate_n3: user.role === 'rector' && ev.status === 'n2_approved',
    },
  };
}

// Liste des manifestations visibles par l'utilisateur (gestion, validation, comité)
r.get('/', (req, res) => {
  const u = req.user;
  const events = all('SELECT * FROM events ORDER BY COALESCE(start_date, created_at) DESC')
    .filter((ev) => canViewEvent(u, ev) || committeeRole(u, ev.id))
    .map((ev) => summary(ev, u));
  res.json({ events });
});

r.get('/:id', withEvent((u, ev) => canViewEvent(u, ev) || committeeRole(u, ev.id)), (req, res) => {
  const ev = req.event;
  const { steps, log } = eventTimeline(ev);
  const validations = all(`SELECT v.*, u.first_name || ' ' || u.last_name AS author FROM validations v JOIN users u ON u.id = v.author_id
                           WHERE event_id = ? ORDER BY v.id`, ev.id);
  res.json({
    event: summary(ev, req.user), themes: themesOf(ev.id), committee: committeeOf(ev.id),
    validations, timeline: steps, log, stats: eventStats(ev.id),
    room_conflicts: roomConflicts(ev.room_code, ev.start_date, ev.end_date, ev.id),
  });
});

function pick(body, fields) {
  const out = {};
  for (const f of fields) if (f in body) out[f] = body[f] === '' ? null : body[f];
  return out;
}

function saveThemes(eventId, themes) {
  if (!Array.isArray(themes)) return;
  const existing = themesOf(eventId);
  const keep = new Set();
  for (const t of themes) {
    if (!t?.label?.trim()) continue;
    if (t.id && existing.some((e) => e.id === t.id)) {
      run('UPDATE themes SET label = ?, label_en = ? WHERE id = ?', t.label.trim(), t.label_en || null, t.id);
      keep.add(t.id);
    } else {
      keep.add(Number(run('INSERT INTO themes (event_id, label, label_en) VALUES (?,?,?)', eventId, t.label.trim(), t.label_en || null).lastInsertRowid));
    }
  }
  for (const e of existing) {
    if (!keep.has(e.id) && !one('SELECT 1 FROM submissions WHERE theme_id = ?', e.id)) run('DELETE FROM themes WHERE id = ?', e.id);
  }
}

// EV-01 — création d'un brouillon (A2 enseignant, N4 directeur de labo)
r.post('/', requireRole(...ORGANIZER_ROLES), (req, res) => {
  const data = pick(req.body || {}, EDITABLE_FIELDS);
  if (!data.title || String(data.title).trim().length < 3) return fail(res, 400, 'Intitulé requis', { fields: { title: 'Intitulé requis' } });
  data.unit_id = data.unit_id ?? req.user.unit_id;
  const id = tx(() => {
    const cols = Object.keys(data);
    const info = run(`INSERT INTO events (slug, organizer_id, ${cols.join(',')}) VALUES (?, ?, ${cols.map(() => '?').join(',')})`,
      `tmp-${randomCode(6)}`, req.user.id, ...Object.values(data));
    const newId = Number(info.lastInsertRowid);
    run('UPDATE events SET slug = ? WHERE id = ?', `${slugify(data.title)}-${newId}`, newId);
    saveThemes(newId, req.body.themes);
    return newId;
  });
  audit('event', id, 'Brouillon créé', req.user);
  res.status(201).json({ event: summary(load(id), req.user) });
});

// Sauvegarde (brouillon auto-sauvegardé, ou mise à jour après publication)
r.put('/:id', withEvent(canManageEvent), (req, res) => {
  const ev = req.event;
  const editable = ['draft', 'returned'].includes(ev.status) ? EDITABLE_FIELDS
    : ev.status === 'published' ? POST_PUBLISH_FIELDS : [];
  if (!editable.length) return fail(res, 409, 'La manifestation ne peut plus être modifiée à ce stade');
  const data = pick(req.body || {}, editable);
  if (data.title) data.title = String(data.title).trim();
  if (Object.keys(data).length) {
    run(`UPDATE events SET ${Object.keys(data).map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
      ...Object.values(data), now(), ev.id);
  }
  if (['draft', 'returned'].includes(ev.status)) saveThemes(ev.id, req.body.themes);
  else if (ev.status === 'published' && Array.isArray(req.body.themes)) saveThemes(ev.id, req.body.themes);
  res.json({ event: summary(load(ev.id), req.user), themes: themesOf(ev.id) });
});

r.delete('/:id', withEvent(canManageEvent), (req, res) => {
  if (req.event.status !== 'draft') return fail(res, 409, 'Seul un brouillon peut être supprimé');
  run('DELETE FROM events WHERE id = ?', req.event.id);
  res.json({ ok: true });
});

// W1.1 — soumission de la proposition (accusé de réception horodaté)
r.post('/:id/submit', withEvent(canManageEvent), (req, res) => {
  const ev = req.event;
  if (!['draft', 'returned'].includes(ev.status)) return fail(res, 409, 'Proposition déjà soumise');
  const errors = validateEvent(ev, themesOf(ev.id));
  if (Object.keys(errors).length) return fail(res, 422, 'Le dossier est incomplet', { fields: errors });
  const ts = now();
  run(`UPDATE events SET status = 'submitted', submitted_at = ?, updated_at = ? WHERE id = ?`, ts, ts, ev.id);
  audit('event', ev.id, ev.status === 'returned' ? 'Proposition corrigée et resoumise' : 'Proposition soumise (accusé de réception)', req.user);
  notify(req.user, `Accusé de réception — ${ev.title}`,
    `Votre proposition a été reçue le ${ts} UTC. Elle est transmise à la faculté (N2) pour avis.`, `/dashboard/events/${ev.id}`);
  const fac = facultyOf(ev.unit_id);
  for (const dean of all(`SELECT * FROM users WHERE role = 'dean'`)) {
    if (facultyOf(dean.unit_id) === fac) notify(dean, `Avis requis — ${ev.title}`, 'Une nouvelle proposition de manifestation attend votre avis motivé.', `/dashboard/events/${ev.id}`);
  }
  res.json({ event: summary(load(ev.id), req.user) });
});

// W1.2 / W1.3 — avis N2 (faculté) puis validation N3 (rectorat)
r.post('/:id/validations', requireRole('dean', 'rector'), withEvent(), (req, res) => {
  const ev = req.event; const u = req.user;
  const level = u.role === 'dean' ? 'N2' : 'N3';
  if (level === 'N2' && (ev.status !== 'submitted' || facultyOf(ev.unit_id) !== facultyOf(u.unit_id))) return fail(res, 409, "Ce dossier n'attend pas l'avis de votre faculté");
  if (level === 'N3' && ev.status !== 'n2_approved') return fail(res, 409, "Le dossier doit d'abord recevoir l'avis favorable de la faculté (N2)");
  const { decision, opinion, resources, budget_allocated, budget_code } = req.body || {};
  const fields = {};
  if (!['approved', 'rejected'].includes(decision)) fields.decision = 'Décision requise';
  if (!opinion || String(opinion).trim().length < 10) fields.opinion = 'Avis motivé requis (10 caractères minimum)';
  if (level === 'N3' && decision === 'approved') {
    if (!(Number(budget_allocated) >= 0) || budget_allocated === '' || budget_allocated == null) fields.budget_allocated = 'Budget alloué requis';
    if (!budget_code || !/^[A-Z0-9][A-Z0-9.\-/]{3,}$/i.test(budget_code)) fields.budget_code = 'Code budgétaire requis (ex. 21-13-04)';
  }
  if (Object.keys(fields).length) return fail(res, 422, 'Formulaire incomplet', { fields });

  const organizer = one('SELECT * FROM users WHERE id = ?', ev.organizer_id);
  const ts = now();
  tx(() => {
    run('INSERT INTO validations (event_id, level, decision, opinion, resources, budget_allocated, budget_code, author_id) VALUES (?,?,?,?,?,?,?,?)',
      ev.id, level, decision, opinion.trim(), resources || null, level === 'N3' ? Number(budget_allocated) || null : null, level === 'N3' ? budget_code : null, u.id);
    if (decision === 'rejected') {
      run(`UPDATE events SET status = 'returned', updated_at = ? WHERE id = ?`, ts, ev.id);
    } else if (level === 'N2') {
      run(`UPDATE events SET status = 'n2_approved', resources_allocated = ?, updated_at = ? WHERE id = ?`, resources || null, ts, ev.id);
    } else {
      run(`UPDATE events SET status = 'published', budget_allocated = ?, budget_code = ?, published_at = ?, updated_at = ? WHERE id = ?`,
        Number(budget_allocated), budget_code, ts, ts, ev.id);
      if (ev.room_code && !roomConflicts(ev.room_code, ev.start_date, ev.end_date, ev.id).length) {
        run('INSERT INTO room_bookings (room_code, start_date, end_date, label, event_id) VALUES (?,?,?,?,?)', ev.room_code, ev.start_date, ev.end_date, ev.title, ev.id);
      }
    }
  });
  const label = decision === 'rejected' ? `Refus ${level}` : level === 'N2' ? 'Avis favorable de la faculté (N2)' : 'Validation du rectorat (N3) — publication';
  audit('event', ev.id, label, u, { opinion, budget_allocated, budget_code, resources });
  if (decision === 'rejected') {
    notify(organizer, `Dossier renvoyé — ${ev.title}`, `Votre proposition a été renvoyée (${level}).\n\nMotif : ${opinion}`, `/dashboard/events/${ev.id}`);
  } else if (level === 'N2') {
    notify(organizer, `Avis favorable de la faculté — ${ev.title}`, `Avis : ${opinion}`, `/dashboard/events/${ev.id}`);
    for (const rec of all(`SELECT * FROM users WHERE role = 'rector'`)) notify(rec, `Validation budgétaire requise — ${ev.title}`, 'Un dossier attend la validation du rectorat.', `/dashboard/events/${ev.id}`);
  } else {
    notify(organizer, `Manifestation validée et publiée — ${ev.title}`, `Budget alloué : ${budget_allocated} DA — code budgétaire ${budget_code}. La page publique est en ligne.`, `/e/${ev.slug}`);
  }
  res.json({ event: summary(load(ev.id), u) });
});

// EV-03 — comité scientifique (membres internes et externes, rôles par événement)
r.get('/:id/committee', withEvent((u, ev) => canViewEvent(u, ev)), (req, res) => res.json({ committee: committeeOf(req.event.id) }));

r.post('/:id/committee', withEvent(canManageEvent), (req, res) => {
  const ev = req.event;
  const { mode, login, role, first_name, last_name, email, institution, title } = req.body || {};
  if (!['president', 'reviewer'].includes(role)) return fail(res, 400, 'Rôle invalide');
  let user; let external = 0; let invite = null;
  if (mode === 'external') {
    const mail = String(email || '').trim().toLowerCase();
    if (!first_name || !last_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) || !institution) return fail(res, 400, 'Nom, prénom, e-mail et établissement requis');
    user = one('SELECT * FROM users WHERE lower(login) = ?', mail);
    if (!user) {
      invite = randomCode(24);
      const inst = findOrCreateInstitution(institution);
      const info = run(`INSERT INTO users (login, email, first_name, last_name, title, role, institution_id, invite_token) VALUES (?,?,?,?,?, 'external', ?, ?)`,
        mail, mail, first_name.trim(), last_name.trim(), title || null, inst.id, invite);
      user = one('SELECT * FROM users WHERE id = ?', info.lastInsertRowid);
    } else if (!user.password_hash) invite = user.invite_token;
    external = user.role === 'external' ? 1 : 0;
  } else {
    user = one(`SELECT * FROM users WHERE lower(login) = lower(?) AND role IN ('teacher','lab_director','dean','rector','dept','external')`, String(login || '').trim());
    if (!user) return fail(res, 404, 'Aucun enseignant trouvé avec cet e-mail');
    external = user.role === 'external' ? 1 : 0;
  }
  if (one('SELECT 1 FROM committee_members WHERE event_id = ? AND user_id = ?', ev.id, user.id)) return fail(res, 409, 'Déjà membre du comité');
  if (role === 'president' && one(`SELECT 1 FROM committee_members WHERE event_id = ? AND role = 'president'`, ev.id)) return fail(res, 409, 'Le comité a déjà un président');
  run('INSERT INTO committee_members (event_id, user_id, role, external, invited_at, accepted_at) VALUES (?,?,?,?,?,?)',
    ev.id, user.id, role, external, now(), invite ? null : now());
  audit('event', ev.id, `Comité : ajout de ${user.first_name} ${user.last_name} (${role === 'president' ? 'président' : 'évaluateur'}${external ? ', externe' : ''})`, req.user);
  const link = invite ? `/dashboard/invitation/${invite}` : '/dashboard';
  notify(user, `Invitation au comité scientifique — ${ev.title}`,
    `Bonjour ${user.first_name},\n\nVous êtes invité(e) à rejoindre le comité scientifique de « ${ev.title} » en tant que ${role === 'president' ? 'président(e)' : 'évaluateur·rice'}.${invite ? '\nActivez votre espace via le lien ci-dessous.' : ''}`, link);
  res.status(201).json({ committee: committeeOf(ev.id), invite_link: invite ? link : null });
});

r.delete('/:id/committee/:memberId', withEvent(canManageEvent), (req, res) => {
  const m = one('SELECT * FROM committee_members WHERE id = ? AND event_id = ?', Number(req.params.memberId), req.event.id);
  if (!m) return fail(res, 404, 'Membre introuvable');
  if (one('SELECT 1 FROM reviews r JOIN submissions s ON s.id = r.submission_id WHERE s.event_id = ? AND r.reviewer_id = ?', req.event.id, m.user_id)) {
    return fail(res, 409, 'Ce membre a déjà des évaluations assignées');
  }
  run('DELETE FROM committee_members WHERE id = ?', m.id);
  audit('event', req.event.id, 'Comité : retrait d’un membre', req.user);
  res.json({ committee: committeeOf(req.event.id) });
});

// W2.2 — clôture de l'appel et assignation automatique
r.post('/:id/assign', withEvent(canChairEvent), (req, res) => {
  const ev = req.event;
  if (ev.status !== 'published') return fail(res, 409, "L'appel n'est pas publié");
  if (cfpState(ev) !== 'closed') {
    if (!req.body?.force) return fail(res, 409, "L'appel est encore ouvert : confirmez la clôture anticipée");
    const ts = new Date(Date.now() - 60_000).toISOString().slice(0, 16);
    run('UPDATE events SET cfp_deadline = ? WHERE id = ?', ts, ev.id);
    audit('event', ev.id, "Clôture anticipée de l'appel à communications", req.user);
  }
  const result = assignReviewers(ev.id, req.user);
  res.json(result);
});

// CO-06 — tableau de bord du président
r.get('/:id/evaluation', withEvent(canChairEvent), (req, res) => {
  const ev = req.event;
  const subs = all(`SELECT s.*, t.label AS theme FROM submissions s LEFT JOIN themes t ON t.id = s.theme_id
                    WHERE s.event_id = ? AND s.status != 'superseded' ORDER BY s.number`, ev.id);
  const today = new Date().toISOString().slice(0, 10);
  const late = ev.review_deadline && today > ev.review_deadline;
  const rows = subs.map((s) => {
    const reviews = all(`SELECT r.id, r.anon_label, r.overall, r.recommendation, r.submitted_at, r.reminders, r.last_reminder_at, r.comment_confidential,
                                u.first_name || ' ' || u.last_name AS reviewer, i.name AS reviewer_institution
                         FROM reviews r JOIN users u ON u.id = r.reviewer_id LEFT JOIN institutions i ON i.id = u.institution_id
                         WHERE r.submission_id = ? ORDER BY r.anon_label`, s.root_id ?? s.parent_id ?? s.id);
    const done = reviews.filter((x) => x.submitted_at);
    const authors = all('SELECT full_name, affiliation FROM submission_authors WHERE submission_id = ? ORDER BY position', s.id);
    return {
      id: s.id, number: s.number, title: s.title, theme: s.theme, status: s.status, version: s.version, decision_at: s.decision_at,
      authors, reviews: reviews.map((x) => ({ ...x, late: !x.submitted_at && late })),
      progress: `${done.length}/${reviews.length}`,
      average: done.length ? Math.round((done.reduce((a, x) => a + x.overall, 0) / done.length) * 100) / 100 : null,
    };
  });
  const reviewers = all(`SELECT u.id, u.first_name || ' ' || u.last_name AS name, i.name AS institution,
                                COUNT(r.id) AS assigned, SUM(CASE WHEN r.submitted_at IS NOT NULL THEN 1 ELSE 0 END) AS done
                         FROM committee_members c JOIN users u ON u.id = c.user_id LEFT JOIN institutions i ON i.id = u.institution_id
                         LEFT JOIN reviews r ON r.reviewer_id = u.id AND r.submission_id IN (SELECT id FROM submissions WHERE event_id = ?)
                         WHERE c.event_id = ? GROUP BY u.id ORDER BY name`, ev.id, ev.id);
  res.json({ event: summary(ev, req.user), submissions: rows, reviewers, review_deadline_passed: !!late });
});

// Relance groupée des évaluateurs en retard
r.post('/:id/remind-late', withEvent(canChairEvent), (req, res) => {
  const pending = all(`SELECT r.id, r.reviewer_id FROM reviews r JOIN submissions s ON s.id = r.submission_id WHERE s.event_id = ? AND r.submitted_at IS NULL`, req.event.id);
  const by = new Map();
  for (const p of pending) by.set(p.reviewer_id, (by.get(p.reviewer_id) || 0) + 1);
  for (const [rid, n] of by) {
    notify(one('SELECT * FROM users WHERE id = ?', rid), `Relance — ${n} évaluation(s) en attente`, `Merci de finaliser vos évaluations pour « ${req.event.title} » avant le ${req.event.review_deadline ?? 'plus vite possible'}.`, '/dashboard/reviews');
  }
  run(`UPDATE reviews SET reminders = reminders + 1, last_reminder_at = ? WHERE id IN (${pending.map((p) => p.id).join(',') || 0})`, now());
  audit('event', req.event.id, `Relance de ${by.size} évaluateur(s)`, req.user);
  res.json({ reminded: by.size });
});

// Clôture de la manifestation → attestations délivrées aux présents (IN-05)
r.post('/:id/close', withEvent(canManageEvent), (req, res) => {
  const ev = req.event;
  if (ev.status !== 'published') return fail(res, 409, 'Seule une manifestation publiée peut être clôturée');
  const ts = now();
  run(`UPDATE events SET status = 'closed', ended_at = ?, updated_at = ? WHERE id = ?`, ts, ts, ev.id);
  const present = all('SELECT * FROM registrations WHERE event_id = ? AND present = 1', ev.id);
  for (const reg of present) {
    const code = documentCode('certificate', 'registration', reg.id);
    notify(reg.user_id ? one('SELECT * FROM users WHERE id = ?', reg.user_id) : reg.email,
      `Attestation de participation — ${ev.title}`, `Bonjour ${reg.first_name},\n\nVotre attestation est disponible : ${docLink(code)}`, `/e/${ev.slug}/inscription/${reg.reference}`);
  }
  audit('event', ev.id, `Manifestation terminée — ${present.length} attestation(s) délivrée(s)`, req.user);
  res.json({ event: summary(load(ev.id), req.user), certificates: present.length });
});

// Inscrits (organisateur ✓, ATS ✓ pour le contrôle d'accès, N1–N4 ◎ lecture)
const canSeeRegistrations = (u, ev) => canViewEvent(u, ev);
r.get('/:id/registrations', withEvent(canSeeRegistrations), (req, res) => {
  const regs = all(`SELECT id, reference, first_name, last_name, email, affiliation, category, fee, payment_status, transaction_ref, paid_at,
                           present, checked_in_at, housing, housing_nights, created_at
                    FROM registrations WHERE event_id = ? ORDER BY created_at DESC`, req.event.id);
  res.json({ registrations: regs, stats: eventStats(req.event.id) });
});

r.get('/:id/registrations.csv', withEvent(canSeeRegistrations), (req, res) => {
  const regs = all('SELECT * FROM registrations WHERE event_id = ? ORDER BY last_name', req.event.id);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Référence', 'Nom', 'Prénom', 'E-mail', 'Établissement', 'Catégorie', 'Tarif (DA)', 'Paiement', 'Transaction', 'Présent', 'Pointé le', 'Hébergement'];
  const lines = regs.map((x) => [x.reference, x.last_name, x.first_name, x.email, x.affiliation, CATEGORY_LABELS[x.category], x.fee,
    x.payment_status === 'paid' ? 'Payé' : 'En attente', x.transaction_ref, x.present ? 'Oui' : 'Non', x.checked_in_at, x.housing ? `${x.housing_nights} nuit(s)` : ''].map(esc).join(';'));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="inscrits-${req.event.slug}.csv"`);
  res.send('﻿' + [head.map(esc).join(';'), ...lines].join('\r\n'));
});

// EV-06 (bonus) — programme construit à partir des communications acceptées
r.post('/:id/program/auto', withEvent(canManageEvent), (req, res) => {
  const ev = req.event;
  const accepted = all(`SELECT s.id, s.theme_id, t.label FROM submissions s LEFT JOIN themes t ON t.id = s.theme_id
                        WHERE s.event_id = ? AND s.status IN ('accepted','final') ORDER BY s.theme_id, s.number`, ev.id);
  const groups = new Map();
  for (const s of accepted) { const k = s.label || 'Session générale'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  let minutes = 9 * 60 + 30; let n = 1;
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  tx(() => {
    for (const [label, list] of groups) {
      for (const s of list) {
        run('UPDATE submissions SET session_label = ?, slot = ? WHERE id = ?', `Session ${n} — ${label}`, `${fmt(minutes)}–${fmt(minutes + 20)}`, s.id);
        minutes += 20;
      }
      minutes += 15; n++;
      if (minutes >= 12 * 60 + 30 && minutes < 14 * 60) minutes = 14 * 60;
    }
  });
  audit('event', ev.id, `Programme généré (${accepted.length} communication(s))`, req.user);
  res.json({ program: programOf(ev.id) });
});
r.put('/:id/program/:subId', withEvent(canManageEvent), (req, res) => {
  const { session_label, slot } = req.body || {};
  run('UPDATE submissions SET session_label = ?, slot = ? WHERE id = ? AND event_id = ?', session_label || null, slot || null, Number(req.params.subId), req.event.id);
  res.json({ program: programOf(req.event.id) });
});
r.get('/:id/program', withEvent((u, ev) => canViewEvent(u, ev)), (req, res) => res.json({ program: programOf(req.event.id) }));

export function programOf(eventId) {
  return all(`SELECT s.id, s.number, s.title, s.session_label, s.slot, s.status,
                     (SELECT group_concat(full_name, ', ') FROM submission_authors a WHERE a.submission_id = s.id) AS authors
              FROM submissions s WHERE s.event_id = ? AND s.status IN ('accepted','final') ORDER BY s.slot IS NULL, s.slot, s.number`, eventId);
}

// M7 (bonus) — livre d'actes, archivage BIB, transmission ASJP, rapport final
r.post('/:id/proceedings', withEvent(canManageEvent), async (req, res) => {
  const ev = req.event;
  if (ev.status !== 'closed' && ev.status !== 'archived') return fail(res, 409, 'Disponible après la clôture de la manifestation');
  const papers = all(`SELECT id FROM submissions WHERE event_id = ? AND status IN ('accepted','final')`, ev.id);
  if (!papers.length) return fail(res, 409, 'Aucune communication acceptée');
  const code = documentCode('proceedings', 'event', ev.id);
  const reportCode = documentCode('report', 'event', ev.id);
  const payload = { title: `Actes — ${ev.title}`, papers: papers.length, url: docLink(code), year: (ev.start_date || '').slice(0, 4) };
  const bib = mockBib(ev, payload);
  const asjp = mockAsjp(ev, payload);
  run(`UPDATE events SET status = 'archived', updated_at = ? WHERE id = ?`, now(), ev.id);
  audit('event', ev.id, `Actes générés, archivés dans BIB (${bib.record_id}) et transmis à ASJP (${asjp.doi})`, req.user);
  for (const u of all(`SELECT * FROM users WHERE role IN ('dean','rector')`)) {
    notify(u, `Rapport final — ${ev.title}`, 'Le rapport final de la manifestation est disponible.', docLink(reportCode));
  }
  res.json({ proceedings: docLink(code), report: docLink(reportCode), bib, asjp });
});

// Vérification de disponibilité de salle (EV-05, mock R13)
r.get('/-/rooms', (req, res) => {
  const { start, end, event_id } = req.query;
  const rooms = all('SELECT * FROM rooms ORDER BY code').map((room) => {
    const conflicts = roomConflicts(room.code, start, end, event_id ? Number(event_id) : null);
    return { ...room, available: conflicts.length === 0, conflicts: conflicts.map((c) => c.label) };
  });
  res.json({ rooms });
});
export default r;
