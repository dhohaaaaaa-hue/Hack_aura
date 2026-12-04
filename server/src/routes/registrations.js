import { Router } from 'express';
import { all, one, run, tx, now } from '../db.js';
import { requireAuth } from '../auth.js';
import { canManageEvent } from '../rbac.js';
import { audit } from '../services/audit.js';
import { notify } from '../services/notify.js';
import { randomCode, verifyWebhook } from '../services/security.js';
import { initiatePayment, processWebhook, PaymentError, PROVIDERS } from '../services/payments.js';
import { documentCode, docLink } from '../services/documents.js';
import { CATEGORY_LABELS, EVENT_TYPES } from '../services/pdf.js';
import { history } from '../services/audit.js';
import { cfpState } from '../services/events.js';

export const CATEGORIES = ['presenter', 'listener', 'student'];
export const feeFor = (ev, category) => ({ presenter: ev.fee_presenter, listener: ev.fee_listener, student: ev.fee_student })[category];

export class RegistrationError extends Error {
  constructor(message, status = 400, fields = null, existing = null) { super(message); this.status = status; this.fields = fields; this.existing = existing; }
}

/**
 * IN-01 — inscription par catégorie. Une inscription existante non payée (même e-mail)
 * est reprise : aucun doublon n'est créé lors d'un nouvel essai.
 */
export function registerParticipant(ev, input, user = null) {
  if (!ev || ev.status !== 'published') throw new RegistrationError('Les inscriptions ne sont pas ouvertes pour cette manifestation', 403);
  const d = {
    first_name: String(input.first_name || '').trim(), last_name: String(input.last_name || '').trim(),
    email: String(input.email || '').trim().toLowerCase(), phone: String(input.phone || '').trim() || null,
    affiliation: String(input.affiliation || '').trim() || null, category: input.category,
    housing: input.housing === true || input.housing === 'on' || input.housing === '1' ? 1 : 0,
    housing_nights: Math.max(0, Math.min(7, Number(input.housing_nights) || 0)),
  };
  const fields = {};
  if (d.first_name.length < 2) fields.first_name = 'Prénom requis';
  if (d.last_name.length < 2) fields.last_name = 'Nom requis';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) fields.email = 'Adresse e-mail invalide';
  if (!CATEGORIES.includes(d.category)) fields.category = 'Catégorie requise';
  if (d.housing && d.housing_nights < 1) fields.housing_nights = 'Nombre de nuits requis';
  if (Object.keys(fields).length) throw new RegistrationError('Formulaire incomplet', 422, fields);

  return tx(() => {
    const existing = one('SELECT * FROM registrations WHERE event_id = ? AND email = ?', ev.id, d.email);
    if (existing?.payment_status === 'paid') throw new RegistrationError('Cette adresse est déjà inscrite et le paiement est confirmé.', 409, null, existing);
    if (d.housing && !existing?.housing) {
      // IN-07 — quota de places en résidence universitaire
      const used = one(`SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND housing = 1`, ev.id).n;
      if (used >= ev.housing_quota) throw new RegistrationError(`Hébergement complet (${ev.housing_quota} places).`, 409, { housing: 'Plus de place disponible' });
    }
    const fee = feeFor(ev, d.category);
    if (existing) {
      run(`UPDATE registrations SET first_name = ?, last_name = ?, phone = ?, affiliation = ?, category = ?, fee = ?, housing = ?, housing_nights = ?, user_id = COALESCE(user_id, ?) WHERE id = ?`,
        d.first_name, d.last_name, d.phone, d.affiliation, d.category, fee, d.housing, d.housing_nights, user?.id ?? null, existing.id);
      audit('registration', existing.id, 'Inscription reprise (pas de doublon)', user);
      return { registration: one('SELECT * FROM registrations WHERE id = ?', existing.id), resumed: true };
    }
    const reference = `INS-${randomCode(8)}`;
    const info = run(`INSERT INTO registrations (reference, event_id, user_id, first_name, last_name, email, phone, affiliation, category, fee, housing, housing_nights)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, reference, ev.id, user?.id ?? null, d.first_name, d.last_name, d.email, d.phone, d.affiliation, d.category, fee, d.housing, d.housing_nights);
    const id = Number(info.lastInsertRowid);
    audit('registration', id, `Inscription (${CATEGORY_LABELS[d.category]}, ${fee} DA)`, user);
    if (fee <= 0) {
      run(`UPDATE registrations SET payment_status = 'paid', paid_at = ?, transaction_ref = 'GRATUIT' WHERE id = ?`, now(), id);
      documentCode('badge', 'registration', id);
    }
    return { registration: one('SELECT * FROM registrations WHERE id = ?', id), resumed: false };
  });
}

/** Vue d'une inscription (page de suivi W3) */
export function registrationView(reg) {
  const ev = one('SELECT * FROM events WHERE id = ?', reg.event_id);
  const payments = all('SELECT transaction_ref, provider, amount, status, created_at, completed_at FROM payments WHERE registration_id = ? ORDER BY id', reg.id);
  const paidPayment = one(`SELECT id FROM payments WHERE registration_id = ? AND status = 'succeeded'`, reg.id);
  const ended = ['closed', 'archived'].includes(ev.status);
  const docs = {};
  if (reg.payment_status === 'paid') {
    if (paidPayment) docs.receipt = docLink(documentCode('receipt', 'payment', paidPayment.id));
    docs.badge = docLink(documentCode('badge', 'registration', reg.id));
  }
  if (ended && reg.present) docs.certificate = docLink(documentCode('certificate', 'registration', reg.id));
  const steps = [
    { key: 'form', label: 'Formulaire d’inscription', state: 'done', at: reg.created_at },
    { key: 'pay', label: 'Paiement en ligne et reçu', state: reg.payment_status === 'paid' ? 'done' : 'current', at: reg.paid_at,
      note: reg.payment_status !== 'paid' && payments.some((p) => p.status === 'failed' || p.status === 'timeout') ? 'Dernier essai non abouti — vous pouvez relancer le paiement' : null },
    { key: 'badge', label: 'Badge et contrôle à l’entrée', state: reg.present ? 'done' : reg.payment_status === 'paid' ? 'current' : 'upcoming', at: reg.checked_in_at },
    { key: 'cert', label: 'Attestation de participation', state: docs.certificate ? 'done' : reg.present ? 'current' : 'upcoming',
      note: reg.present && !ended ? 'Délivrée à la clôture de la manifestation' : null },
  ];
  return {
    reference: reg.reference, first_name: reg.first_name, last_name: reg.last_name, email: reg.email, affiliation: reg.affiliation,
    category: reg.category, category_label: CATEGORY_LABELS[reg.category], fee: reg.fee, payment_status: reg.payment_status,
    transaction_ref: reg.transaction_ref, paid_at: reg.paid_at, present: !!reg.present, checked_in_at: reg.checked_in_at,
    housing: !!reg.housing, housing_nights: reg.housing_nights, created_at: reg.created_at,
    event: { id: ev.id, slug: ev.slug, title: ev.title, start_date: ev.start_date, end_date: ev.end_date, venue: ev.venue, status: ev.status },
    payments, documents: docs, timeline: steps, log: history('registration', reg.id),
  };
}

const r = Router();
const fail = (res, e) => res.status(e.status || 500).json({ error: e.message, fields: e.fields ?? undefined });

r.post('/public/events/:slug/registrations', (req, res) => {
  const ev = one('SELECT * FROM events WHERE slug = ?', req.params.slug);
  try {
    const { registration, resumed } = registerParticipant(ev, req.body || {}, req.user);
    res.status(resumed ? 200 : 201).json({ registration: registrationView(registration), resumed });
  } catch (e) { fail(res, e); }
});

// Données publiques d'une manifestation publiée (appel à communications)
r.get('/public/events/:key', (req, res) => {
  const ev = one(`SELECT * FROM events WHERE (slug = ? OR id = ?) AND status IN ('published','closed','archived')`, req.params.key, Number(req.params.key) || -1);
  if (!ev) return res.status(404).json({ error: 'Manifestation introuvable' });
  const pick = ['id', 'slug', 'type', 'title', 'title_en', 'start_date', 'end_date', 'venue', 'cfp_open', 'cfp_deadline', 'notification_date',
    'submission_format', 'fee_presenter', 'fee_listener', 'fee_student', 'housing_quota', 'status'];
  res.json({
    event: { ...Object.fromEntries(pick.map((k) => [k, ev[k]])), type_label: EVENT_TYPES[ev.type], cfp_state: cfpState(ev) },
    themes: all('SELECT id, label, label_en FROM themes WHERE event_id = ? ORDER BY id', ev.id),
  });
});

r.get('/public/registrations/:ref', (req, res) => {
  const reg = one('SELECT * FROM registrations WHERE reference = ?', req.params.ref);
  if (!reg) return res.status(404).json({ error: 'Inscription introuvable' });
  res.json({ registration: registrationView(reg) });
});

// IN-02 — paiement : création de la transaction et redirection vers la passerelle simulée
r.post('/payments/checkout', (req, res) => {
  const reg = one('SELECT * FROM registrations WHERE reference = ?', String(req.body?.reference || ''));
  if (!reg) return res.status(404).json({ error: 'Inscription introuvable' });
  try {
    const p = initiatePayment(reg, req.body?.provider || 'CIB');
    res.status(201).json(p ? { transaction_ref: p.transaction_ref, amount: p.amount, gateway_url: `/mock/gateway/${p.transaction_ref}` } : { free: true });
  } catch (e) { fail(res, e); }
});

// Webhook de confirmation (signé HMAC, idempotent)
r.post('/payments/webhook', (req, res) => {
  const payload = JSON.stringify({ transaction_ref: req.body?.transaction_ref, status: req.body?.status });
  if (!verifyWebhook(payload, req.get('X-Gateway-Signature'))) return res.status(401).json({ error: 'Signature invalide' });
  try {
    const out = processWebhook(req.body);
    res.json({ ok: true, replay: out.replay, payment_status: out.registration.payment_status, transaction_status: out.payment.status });
  } catch (e) { fail(res, e instanceof PaymentError ? e : Object.assign(e, { status: 500 })); }
});

r.get('/payments/providers', (_req, res) => res.json({ providers: PROVIDERS }));

// Espace personnel : mes inscriptions (étudiants, enseignants, ATS…)
r.get('/registrations/mine', requireAuth, (req, res) => {
  const regs = all('SELECT * FROM registrations WHERE user_id = ? OR email = ? ORDER BY created_at DESC', req.user.id, (req.user.email || '').toLowerCase());
  res.json({ registrations: regs.map(registrationView) });
});

/** IN-04 — scan du badge par l'ATS : confirme inscription + paiement et pointe la présence */
export function checkIn(code, user) {
  const doc = one(`SELECT * FROM documents WHERE code = ? AND type = 'badge'`, String(code || '').trim().toUpperCase());
  if (!doc) return { ok: false, status: 404, error: 'Badge inconnu : QR Code non reconnu' };
  const reg = one('SELECT * FROM registrations WHERE id = ?', doc.target_id);
  const ev = one('SELECT * FROM events WHERE id = ?', reg.event_id);
  if (!(user.role === 'ats' || user.role === 'admin' || canManageEvent(user, ev))) return { ok: false, status: 403, error: 'Contrôle réservé au personnel ATS et aux organisateurs' };
  const info = {
    reference: reg.reference, name: `${reg.first_name} ${reg.last_name}`, affiliation: reg.affiliation, category: CATEGORY_LABELS[reg.category],
    event: ev.title, payment_status: reg.payment_status, transaction_ref: reg.transaction_ref,
  };
  if (reg.payment_status !== 'paid') return { ok: false, status: 409, error: 'Paiement non confirmé : accès refusé', registration: info };
  if (reg.present) return { ok: true, already: true, registration: { ...info, checked_in_at: reg.checked_in_at } };
  const ts = now();
  run('UPDATE registrations SET present = 1, checked_in_at = ?, checked_in_by = ? WHERE id = ?', ts, user.id, reg.id);
  audit('registration', reg.id, 'Badge scanné — présence pointée', user);
  return { ok: true, already: false, registration: { ...info, checked_in_at: ts } };
}

r.post('/checkin', requireAuth, (req, res) => {
  const out = checkIn(req.body?.code, req.user);
  res.status(out.ok ? 200 : out.status).json(out);
});

/** Vérification publique d'authenticité (QR Code) */
export function verifyDocument(code) {
  const doc = one('SELECT * FROM documents WHERE code = ?', String(code || '').trim().toUpperCase());
  if (!doc) return null;
  const base = { code: doc.code, type: doc.type, issued_at: doc.created_at };
  const evOf = (id) => one('SELECT id, slug, title, type, start_date, end_date, venue, status FROM events WHERE id = ?', id);
  if (doc.type === 'badge' || doc.type === 'certificate') {
    const reg = one('SELECT * FROM registrations WHERE id = ?', doc.target_id);
    const ev = evOf(reg.event_id);
    const valid = doc.type === 'badge' ? reg.payment_status === 'paid' : !!reg.present && ['closed', 'archived'].includes(ev.status);
    return { ...base, valid, holder: `${reg.first_name} ${reg.last_name}`, affiliation: reg.affiliation, category: CATEGORY_LABELS[reg.category],
      payment_status: reg.payment_status, present: !!reg.present, checked_in_at: reg.checked_in_at, event: { ...ev, type_label: EVENT_TYPES[ev.type] } };
  }
  if (doc.type === 'receipt') {
    const p = one('SELECT * FROM payments WHERE id = ?', doc.target_id);
    const reg = one('SELECT * FROM registrations WHERE id = ?', p.registration_id);
    const ev = evOf(reg.event_id);
    return { ...base, valid: p.status === 'succeeded', holder: `${reg.first_name} ${reg.last_name}`, amount: p.amount, transaction_ref: p.transaction_ref,
      paid_at: p.completed_at, event: { ...ev, type_label: EVENT_TYPES[ev.type] } };
  }
  if (doc.type === 'ack') {
    const s = one('SELECT number, title, event_id, created_at FROM submissions WHERE id = ?', doc.target_id);
    const ev = evOf(s.event_id);
    return { ...base, valid: true, number: s.number, title: s.title, received_at: s.created_at, event: { ...ev, type_label: EVENT_TYPES[ev.type] } };
  }
  const ev = evOf(doc.target_id);
  return { ...base, valid: true, event: { ...ev, type_label: EVENT_TYPES[ev.type] } };
}

r.get('/verify/:code', (req, res) => {
  const v = verifyDocument(req.params.code);
  if (!v) return res.status(404).json({ valid: false, error: 'Aucun document ne correspond à ce code' });
  res.json(v);
});

export default r;
