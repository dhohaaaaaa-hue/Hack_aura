// Systèmes externes simulés : passerelle SATIM/CIB/Dahabia, R13 (salles), BIB, ASJP/CERIST
import { Router } from 'express';
import { all, one, run } from '../db.js';
import { config } from '../config.js';
import { signWebhook } from '../services/security.js';
import { markTimeout } from '../services/payments.js';
import { randomCode } from '../services/security.js';
import { fmtMoney } from '../services/pdf.js';
import { roomConflicts } from '../services/events.js';
import { esc } from '../site/layout.js';

export const gateway = Router();

function loadTx(ref) {
  const p = one('SELECT * FROM payments WHERE transaction_ref = ?', ref);
  if (!p) return null;
  const reg = one('SELECT * FROM registrations WHERE id = ?', p.registration_id);
  const ev = one('SELECT slug, title FROM events WHERE id = ?', reg.event_id);
  return { p, reg, ev };
}

gateway.get('/gateway/:tx', (req, res) => {
  const t = loadTx(req.params.tx);
  if (!t) return res.status(404).send('Transaction inconnue');
  const { p, reg, ev } = t;
  const done = p.status !== 'initiated';
  res.send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paiement ${esc(p.provider)} — simulation</title><link rel="stylesheet" href="/assets/gateway.css"></head><body>
<div class="banner" role="note">Environnement de test — passerelle simulée, aucune donnée bancaire n'est saisie ni conservée.</div>
<main class="card">
  <header><span class="brand">${esc(p.provider)}</span><span class="secure">Paiement sécurisé (simulation)</span></header>
  <dl>
    <dt>Marchand</dt><dd>${esc(config.university)}</dd>
    <dt>Objet</dt><dd>Inscription — ${esc(ev.title)}</dd>
    <dt>Payeur</dt><dd>${esc(reg.first_name)} ${esc(reg.last_name)}</dd>
    <dt>Transaction</dt><dd class="mono">${esc(p.transaction_ref)}</dd>
  </dl>
  <div class="amount"><span>Montant</span><strong>${fmtMoney(p.amount)}</strong></div>
  ${done ? `<p class="done">Cette transaction est déjà traitée (${esc(p.status)}).</p><a class="btn" href="/e/${ev.slug}/inscription/${reg.reference}">Retour au site</a>` : `
  <form method="post" action="/mock/gateway/${esc(p.transaction_ref)}">
    <p class="hint">Choisissez l'issue de la transaction à simuler :</p>
    <button class="btn primary" name="outcome" value="succeeded">Autoriser le paiement</button>
    <button class="btn" name="outcome" value="failed">Refuser (solde insuffisant)</button>
    <button class="btn ghost" name="outcome" value="timeout">Ne pas répondre (délai dépassé)</button>
  </form>
  <a class="cancel" href="/e/${ev.slug}/inscription/${reg.reference}">Annuler et revenir au site</a>`}
</main></body></html>`);
});

gateway.post('/gateway/:tx', async (req, res) => {
  const t = loadTx(req.params.tx);
  if (!t) return res.status(404).send('Transaction inconnue');
  const { p, reg, ev } = t;
  const outcome = req.body?.outcome;
  const back = `/e/${ev.slug}/inscription/${reg.reference}`;
  if (outcome === 'timeout') {
    markTimeout(p.transaction_ref);
    return res.redirect(`${back}?pay=timeout`);
  }
  if (!['succeeded', 'failed'].includes(outcome)) return res.redirect(`/mock/gateway/${p.transaction_ref}`);
  // La passerelle notifie le marchand par webhook signé (comme un vrai PSP)
  const payload = JSON.stringify({ transaction_ref: p.transaction_ref, status: outcome });
  try {
    const r = await fetch(`http://127.0.0.1:${config.port}/api/payments/webhook`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gateway-Signature': signWebhook(payload) }, body: payload,
    });
    if (!r.ok) throw new Error(`webhook ${r.status}`);
  } catch (e) {
    console.warn('[gateway] webhook non délivré :', e.message);
    return res.redirect(`${back}?pay=timeout`);
  }
  res.redirect(`${back}?pay=${outcome === 'succeeded' ? 'success' : 'failed'}`);
});

// ---- API REST simulées ----
export const mockApi = Router();

// R13 — disponibilité des salles
mockApi.get('/r13/rooms', (req, res) => {
  const { start, end } = req.query;
  res.json({
    rooms: all('SELECT * FROM rooms ORDER BY code').map((room) => {
      const c = roomConflicts(room.code, start, end);
      return { ...room, available: c.length === 0, bookings: c.map((b) => ({ label: b.label, start: b.start_date, end: b.end_date })) };
    }),
  });
});

export function mockBib(ev, payload) {
  const existing = one(`SELECT * FROM archives WHERE event_id = ? AND system = 'BIB'`, ev.id);
  if (existing) return JSON.parse(existing.payload);
  const record = { record_id: `BIB-${new Date().getFullYear()}-${randomCode(6)}`, title: payload.title, items: payload.papers,
    citation: `${payload.title}. ${config.university}, ${payload.year}.`, archived_at: new Date().toISOString() };
  run(`INSERT INTO archives (event_id, system, external_ref, payload) VALUES (?, 'BIB', ?, ?)`, ev.id, record.record_id, JSON.stringify(record));
  return record;
}
export function mockAsjp(ev, payload) {
  const existing = one(`SELECT * FROM archives WHERE event_id = ? AND system = 'ASJP'`, ev.id);
  if (existing) return JSON.parse(existing.payload);
  const record = { submission_id: `ASJP-${randomCode(8)}`, doi: `10.99999/r6.${ev.id}.${payload.year || 'x'}`, status: 'indexation en cours', received_at: new Date().toISOString() };
  run(`INSERT INTO archives (event_id, system, external_ref, payload) VALUES (?, 'ASJP', ?, ?)`, ev.id, record.doi, JSON.stringify(record));
  return record;
}

mockApi.get('/bib/records', (_req, res) => res.json({ records: all(`SELECT payload FROM archives WHERE system = 'BIB'`).map((x) => JSON.parse(x.payload)) }));
mockApi.get('/asjp/submissions', (_req, res) => res.json({ submissions: all(`SELECT payload FROM archives WHERE system = 'ASJP'`).map((x) => JSON.parse(x.payload)) }));
