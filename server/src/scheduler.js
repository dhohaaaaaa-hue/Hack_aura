// Tâches automatiques : assignation à la clôture de l'appel (W2.2) et relances (W2.3)
import { all, one, run, now } from './db.js';
import { assignReviewers } from './services/assignment.js';
import { notify } from './services/notify.js';
import { audit } from './services/audit.js';
import { cfpState } from './services/events.js';

export function tick(at = new Date()) {
  for (const ev of all(`SELECT * FROM events WHERE status = 'published' AND assignment_done = 0`)) {
    if (cfpState(ev, at) === 'closed') {
      try { assignReviewers(ev.id, null); } catch (e) { console.error('[scheduler] assignation', e); }
    }
  }
  // Relance automatique : J-3 avant la date limite puis chaque jour de retard (au plus une par 24 h)
  const today = at.toISOString().slice(0, 10);
  const in3 = new Date(at.getTime() + 3 * 86400e3).toISOString().slice(0, 10);
  const pending = all(`SELECT r.*, e.title, e.review_deadline, e.id AS event_id FROM reviews r JOIN submissions s ON s.id = r.submission_id
                       JOIN events e ON e.id = s.event_id
                       WHERE r.submitted_at IS NULL AND e.review_deadline IS NOT NULL AND e.review_deadline <= ?
                         AND (r.last_reminder_at IS NULL OR r.last_reminder_at <= datetime('now', '-1 day'))`, in3);
  for (const r of pending) {
    const u = one('SELECT * FROM users WHERE id = ?', r.reviewer_id);
    const late = r.review_deadline < today;
    notify(u, `${late ? 'Retard' : 'Rappel'} — évaluation à remettre`, `Votre évaluation pour « ${r.title} » est attendue avant le ${r.review_deadline}.`, `/dashboard/reviews/${r.id}`);
    run('UPDATE reviews SET reminders = reminders + 1, last_reminder_at = ? WHERE id = ?', now(), r.id);
    audit('submission', r.submission_id, `Relance automatique (${r.anon_label})`, null);
  }
}

export function startScheduler() {
  tick();
  return setInterval(() => { try { tick(); } catch (e) { console.error('[scheduler]', e); } }, 60_000);
}
