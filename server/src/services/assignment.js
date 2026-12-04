// CO-03 — Assignation automatique de N évaluateurs par soumission :
//  * exclusion des conflits d'intérêt (même établissement qu'un des auteurs, ou auteur lui-même)
//  * équilibrage de la charge (on choisit toujours l'évaluateur le moins chargé)
//  * idempotente : on ne fait que compléter les assignations manquantes
import { all, one, run, tx, now } from '../db.js';
import { audit } from './audit.js';
import { notify } from './notify.js';

const LABELS = 'ABCDEFGHIJ';

/** Calcule un plan d'assignation (pure, testable). */
export function planAssignment(submissions, reviewers, n, existing = []) {
  const load = new Map(reviewers.map((r) => [r.id, 0]));
  for (const e of existing) load.set(e.reviewer_id, (load.get(e.reviewer_id) ?? 0) + 1);

  const eligibleFor = (s) => reviewers.filter((r) =>
    r.id !== s.submitter_id &&
    !s.authorEmails.includes((r.email || '').toLowerCase()) &&
    !(r.institution_id && s.institutionIds.includes(r.institution_id)) &&
    !existing.some((e) => e.submission_id === s.id && e.reviewer_id === r.id));

  // Les soumissions les plus contraintes d'abord
  const ordered = [...submissions].sort((a, b) => eligibleFor(a).length - eligibleFor(b).length || a.id - b.id);
  const plan = [];
  const warnings = [];
  for (const s of ordered) {
    const already = existing.filter((e) => e.submission_id === s.id).length;
    const needed = n - already;
    if (needed <= 0) continue;
    const pool = eligibleFor(s).sort((a, b) => load.get(a.id) - load.get(b.id) || a.id - b.id);
    const chosen = pool.slice(0, needed);
    chosen.forEach((r, i) => {
      load.set(r.id, load.get(r.id) + 1);
      plan.push({ submission_id: s.id, reviewer_id: r.id, label: LABELS[already + i] });
    });
    if (chosen.length < needed) warnings.push(`${s.number} : ${chosen.length + already}/${n} évaluateurs sans conflit disponibles`);
  }
  return { plan, warnings, load: Object.fromEntries(load) };
}

export function assignReviewers(eventId, actor = null) {
  const ev = one('SELECT * FROM events WHERE id = ?', eventId);
  const subs = all(`SELECT * FROM submissions WHERE event_id = ? AND status IN ('submitted','under_review') AND parent_id IS NULL`, eventId)
    .map((s) => {
      const authors = all('SELECT email, institution_id FROM submission_authors WHERE submission_id = ?', s.id);
      return {
        ...s,
        authorEmails: authors.map((a) => (a.email || '').toLowerCase()).filter(Boolean),
        institutionIds: authors.map((a) => a.institution_id).filter(Boolean),
      };
    });
  let reviewers = all(`SELECT u.id, u.email, u.institution_id FROM committee_members c JOIN users u ON u.id = c.user_id
                       WHERE c.event_id = ? AND c.role = 'reviewer'`, eventId);
  if (reviewers.length < ev.reviewers_per_submission) {
    // Comité réduit : le président peut compléter
    reviewers = all(`SELECT u.id, u.email, u.institution_id FROM committee_members c JOIN users u ON u.id = c.user_id WHERE c.event_id = ?`, eventId);
  }
  const existing = all('SELECT r.submission_id, r.reviewer_id FROM reviews r JOIN submissions s ON s.id = r.submission_id WHERE s.event_id = ?', eventId);
  const { plan, warnings } = planAssignment(subs, reviewers, ev.reviewers_per_submission, existing);

  tx(() => {
    for (const p of plan) {
      run('INSERT INTO reviews (submission_id, reviewer_id, anon_label) VALUES (?,?,?)', p.submission_id, p.reviewer_id, `Évaluateur ${p.label}`);
    }
    for (const s of subs) run(`UPDATE submissions SET status = 'under_review' WHERE id = ? AND status = 'submitted'`, s.id);
    run('UPDATE events SET assignment_done = 1, updated_at = ? WHERE id = ?', now(), eventId);
  });
  audit('event', eventId, `Assignation automatique : ${plan.length} évaluation(s) créée(s)`, actor, warnings.length ? { warnings } : null);

  const perReviewer = {};
  for (const p of plan) perReviewer[p.reviewer_id] = (perReviewer[p.reviewer_id] || 0) + 1;
  for (const [rid, count] of Object.entries(perReviewer)) {
    const u = one('SELECT * FROM users WHERE id = ?', Number(rid));
    notify(u, `[${ev.title}] ${count} soumission(s) à évaluer`,
      `Bonjour ${u.first_name},\n\n${count} soumission(s) anonymisée(s) vous ont été assignée(s). Date limite d'évaluation : ${ev.review_deadline ?? 'à préciser'}.`,
      '/dashboard/reviews');
  }
  return { created: plan.length, warnings };
}
