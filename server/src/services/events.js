import { all, one } from '../db.js';
import { history } from './audit.js';

export const EVENT_TYPE_KEYS = ['conf_nat', 'conf_int', 'journee', 'workshop', 'seminaire'];
export const EDITABLE_FIELDS = [
  'type', 'title', 'title_en', 'start_date', 'end_date', 'venue', 'room_code', 'objectives', 'description', 'description_en',
  'budget_requested', 'cfp_open', 'cfp_deadline', 'review_deadline', 'notification_date', 'submission_format',
  'reviewers_per_submission', 'fee_presenter', 'fee_listener', 'fee_student', 'housing_quota', 'unit_id',
];
// Champs modifiables après publication (le cadrage validé — budget, type, dates — reste figé)
export const POST_PUBLISH_FIELDS = ['title_en', 'description', 'description_en', 'submission_format', 'review_deadline',
  'notification_date', 'reviewers_per_submission', 'fee_presenter', 'fee_listener', 'fee_student', 'housing_quota', 'cfp_deadline'];

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s));

/** EV-01 — validation (utilisée à la soumission ; le brouillon accepte des champs incomplets). */
export function validateEvent(ev, themes) {
  const e = {};
  if (!EVENT_TYPE_KEYS.includes(ev.type)) e.type = 'Type de manifestation requis';
  if (!ev.title || ev.title.trim().length < 8) e.title = 'Intitulé requis (8 caractères minimum)';
  if (!isDate(ev.start_date)) e.start_date = 'Date de début requise';
  if (!isDate(ev.end_date)) e.end_date = 'Date de fin requise';
  else if (isDate(ev.start_date) && ev.end_date < ev.start_date) e.end_date = 'La fin doit suivre le début';
  if (!ev.venue || ev.venue.trim().length < 3) e.venue = 'Lieu requis';
  if (!ev.objectives || ev.objectives.trim().length < 30) e.objectives = 'Objectifs requis (30 caractères minimum)';
  if (!(Number(ev.budget_requested) > 0)) e.budget_requested = 'Budget prévisionnel requis';
  if (!isDate(ev.cfp_open)) e.cfp_open = "Ouverture de l'appel requise";
  if (!isDate(ev.cfp_deadline)) e.cfp_deadline = 'Date limite de soumission requise';
  else {
    if (isDate(ev.cfp_open) && ev.cfp_deadline <= ev.cfp_open) e.cfp_deadline = "Doit suivre l'ouverture de l'appel";
    if (isDate(ev.start_date) && ev.cfp_deadline > ev.start_date) e.cfp_deadline = 'Doit précéder la manifestation';
  }
  if (ev.review_deadline && isDate(ev.cfp_deadline) && ev.review_deadline < ev.cfp_deadline.slice(0, 10)) e.review_deadline = 'Doit suivre la clôture des soumissions';
  for (const f of ['fee_presenter', 'fee_listener', 'fee_student']) if (!(Number(ev[f]) >= 0)) e[f] = 'Tarif invalide';
  const n = Number(ev.reviewers_per_submission);
  if (!(n >= 1 && n <= 5)) e.reviewers_per_submission = 'Entre 1 et 5 évaluateurs';
  if (!themes || themes.filter((t) => t.label?.trim()).length === 0) e.themes = 'Au moins un thème';
  return e;
}

export function cfpState(ev, at = new Date()) {
  if (ev.status !== 'published') return 'unavailable';
  const t = at.toISOString().slice(0, 16);
  if (ev.cfp_open && t < ev.cfp_open.slice(0, 16)) return 'not_open';
  if (ev.cfp_deadline && t > normalizeDeadline(ev.cfp_deadline)) return 'closed';
  return 'open';
}
// Une date limite sans heure vaut jusqu'à 23:59 inclus
export const normalizeDeadline = (d) => (d.length <= 10 ? `${d}T23:59` : d.replace(' ', 'T').slice(0, 16));

export const STATUS_LABELS = {
  draft: 'Brouillon', submitted: 'En attente avis faculté (N2)', n2_approved: 'En attente validation rectorat (N3)',
  returned: "Renvoyé à l'organisateur", published: 'Publié', closed: 'Terminé', archived: 'Archivé',
};

/** W1 — timeline de validation de l'événement */
export function eventTimeline(ev) {
  const log = history('event', ev.id);
  const at = (re) => [...log].reverse().find((l) => re.test(l.action))?.created_at ?? null;
  const vals = all('SELECT v.*, u.first_name, u.last_name FROM validations v JOIN users u ON u.id = v.author_id WHERE event_id = ? ORDER BY v.id', ev.id);
  const lastN2 = [...vals].reverse().find((v) => v.level === 'N2');
  const lastN3 = [...vals].reverse().find((v) => v.level === 'N3');
  const order = ['draft', 'submitted', 'n2_approved', 'published', 'closed', 'archived'];
  const idx = ev.status === 'returned' ? 0 : order.indexOf(ev.status);
  const step = (key, label, doneAt, i, extra = {}) => ({
    key, label, at: doneAt,
    state: idx > i ? 'done' : idx === i ? 'current' : 'upcoming', ...extra,
  });
  const steps = [
    step('submit', 'Proposition soumise', ev.submitted_at, 0),
    step('n2', 'Avis motivé de la faculté (N2)', lastN2?.decision === 'approved' ? lastN2.created_at : null, 1,
      lastN2 ? { note: `${lastN2.decision === 'approved' ? 'Favorable' : 'Défavorable'} — ${lastN2.first_name} ${lastN2.last_name} : ${lastN2.opinion}` } : {}),
    step('n3', 'Validation budgétaire du rectorat (N3)', lastN3?.decision === 'approved' ? lastN3.created_at : null, 2,
      lastN3 ? { note: lastN3.decision === 'approved' ? `Budget ${lastN3.budget_allocated} DA — code ${lastN3.budget_code}` : `Refus : ${lastN3.opinion}` } : {}),
    step('publish', "Page publique et appel à communications", ev.published_at, 3),
    step('close', 'Manifestation terminée', ev.ended_at, 4),
  ];
  if (ev.status === 'returned') {
    const last = vals[vals.length - 1];
    steps[0].state = 'current';
    steps[0].note = `Dossier renvoyé (${last?.level}) : ${last?.opinion ?? ''}`;
    steps[0].rejected = true;
  }
  if (ev.status === 'published' && ev.assignment_done) steps[3].note = 'Évaluateurs assignés';
  return { steps, log, at };
}

export function eventStats(eventId) {
  const regs = all('SELECT category, fee, payment_status, present FROM registrations WHERE event_id = ?', eventId);
  const subs = all(`SELECT status FROM submissions WHERE event_id = ? AND status != 'superseded'`, eventId);
  const revs = all('SELECT r.overall, r.submitted_at FROM reviews r JOIN submissions s ON s.id = r.submission_id WHERE s.event_id = ?', eventId);
  const paid = regs.filter((r) => r.payment_status === 'paid');
  const present = regs.filter((r) => r.present);
  const byCategory = { presenter: 0, listener: 0, student: 0 };
  regs.forEach((r) => { byCategory[r.category]++; });
  const accepted = subs.filter((s) => ['accepted', 'final'].includes(s.status)).length;
  const decided = subs.filter((s) => ['accepted', 'final', 'rejected', 'minor_revision', 'revised'].includes(s.status)).length;
  const done = revs.filter((r) => r.submitted_at);
  return {
    registered: regs.length, paid: paid.length, pending: regs.length - paid.length, present: present.length,
    presenceRate: paid.length ? Math.round((present.length / paid.length) * 100) : 0,
    revenue: paid.reduce((s, r) => s + r.fee, 0), byCategory,
    submissions: subs.length, accepted, decided,
    rejected: subs.filter((s) => s.status === 'rejected').length,
    acceptanceRate: decided ? Math.round((accepted / decided) * 100) : 0,
    reviewsAssigned: revs.length, reviewsDone: done.length,
    avgScore: done.length ? Math.round((done.reduce((s, r) => s + r.overall, 0) / done.length) * 100) / 100 : null,
    housing: one('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND housing = 1', eventId).n,
  };
}

export function themesOf(eventId) {
  return all('SELECT id, label, label_en FROM themes WHERE event_id = ? ORDER BY id', eventId);
}

export function committeeOf(eventId) {
  return all(`SELECT c.id, c.role, c.external, c.invited_at, c.accepted_at, u.id AS user_id, u.first_name, u.last_name, u.title, u.email,
                     i.name AS institution, i.id AS institution_id
              FROM committee_members c JOIN users u ON u.id = c.user_id LEFT JOIN institutions i ON i.id = u.institution_id
              WHERE c.event_id = ? ORDER BY c.role = 'president' DESC, u.last_name`, eventId);
}

export function slugify(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

export function roomConflicts(roomCode, start, end, excludeEventId = null) {
  if (!roomCode || !start || !end) return [];
  return all(`SELECT * FROM room_bookings WHERE room_code = ? AND start_date <= ? AND end_date >= ? AND (event_id IS NULL OR event_id != ?)`,
    roomCode, end, start, excludeEventId ?? -1);
}
