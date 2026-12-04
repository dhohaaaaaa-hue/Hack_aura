// IN-02 — Passerelle SATIM / CIB / Dahabia simulée.
// Règles : un échec laisse l'inscription « en attente de paiement » ; un nouvel essai
// réutilise la même inscription (pas de doublon) ; le webhook est idempotent.
import { one, run, tx, now } from '../db.js';
import { randomCode } from './security.js';
import { audit } from './audit.js';
import { notify } from './notify.js';
import { documentCode, docLink } from './documents.js';

export const PROVIDERS = ['CIB', 'Dahabia', 'SATIM'];

export class PaymentError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function initiatePayment(registration, provider) {
  if (!PROVIDERS.includes(provider)) throw new PaymentError('Moyen de paiement inconnu');
  if (registration.payment_status === 'paid') throw new PaymentError('Cette inscription est déjà payée', 409);
  if (registration.fee <= 0) return markFree(registration);
  const ref = `TX-${new Date().getFullYear()}-${randomCode(8)}`;
  run('INSERT INTO payments (registration_id, transaction_ref, provider, amount) VALUES (?,?,?,?)',
    registration.id, ref, provider, registration.fee);
  audit('registration', registration.id, `Paiement initié (${provider}, ${ref})`, null);
  return one('SELECT * FROM payments WHERE transaction_ref = ?', ref);
}

function markFree(reg) {
  run(`UPDATE registrations SET payment_status = 'paid', paid_at = ?, transaction_ref = 'GRATUIT' WHERE id = ?`, now(), reg.id);
  return null;
}

/**
 * Traite la notification de la passerelle. Idempotent : rejouer le même webhook
 * ne modifie rien et ne crée aucun doublon.
 * @returns {{ payment, registration, replay: boolean }}
 */
export function processWebhook({ transaction_ref, status }) {
  if (!['succeeded', 'failed'].includes(status)) throw new PaymentError('Statut invalide');
  return tx(() => {
    const p = one('SELECT * FROM payments WHERE transaction_ref = ?', transaction_ref);
    if (!p) throw new PaymentError('Transaction inconnue', 404);
    run('UPDATE payments SET webhook_count = webhook_count + 1 WHERE id = ?', p.id);
    if (p.status === 'succeeded' || p.status === 'failed') {
      return { payment: p, registration: one('SELECT * FROM registrations WHERE id = ?', p.registration_id), replay: true };
    }
    const reg = one('SELECT * FROM registrations WHERE id = ?', p.registration_id);
    const ts = now();
    run('UPDATE payments SET status = ?, completed_at = ? WHERE id = ?', status, ts, p.id);
    if (status === 'succeeded' && reg.payment_status !== 'paid') {
      run(`UPDATE registrations SET payment_status = 'paid', transaction_ref = ?, paid_at = ? WHERE id = ?`, p.transaction_ref, ts, reg.id);
      audit('registration', reg.id, `Paiement confirmé (${p.transaction_ref})`, null);
      const receipt = documentCode('receipt', 'payment', p.id);
      const badge = documentCode('badge', 'registration', reg.id);
      const ev = one('SELECT title, slug FROM events WHERE id = ?', reg.event_id);
      notify(reg.user_id ? one('SELECT * FROM users WHERE id = ?', reg.user_id) : reg.email,
        `Inscription confirmée — ${ev.title}`,
        `Bonjour ${reg.first_name},\n\nVotre paiement de ${reg.fee} DA a été reçu (transaction ${p.transaction_ref}).\nReçu : ${docLink(receipt)}\nBadge : ${docLink(badge)}\n\nPrésentez votre badge (QR Code) à l'entrée.`,
        `/e/${ev.slug}/inscription/${reg.reference}`);
    } else if (status === 'failed' && reg.payment_status !== 'paid') {
      // On conserve l'inscription « en attente de paiement » : un nouvel essai est possible.
      run(`UPDATE registrations SET payment_status = 'pending' WHERE id = ?`, reg.id);
      audit('registration', reg.id, `Paiement refusé (${p.transaction_ref}) — inscription conservée en attente`, null);
    }
    return { payment: one('SELECT * FROM payments WHERE id = ?', p.id), registration: one('SELECT * FROM registrations WHERE id = ?', reg.id), replay: false };
  });
}

/** Résilience : la passerelle n'a pas répondu, la transaction est marquée « timeout ». */
export function markTimeout(transaction_ref) {
  const p = one('SELECT * FROM payments WHERE transaction_ref = ?', transaction_ref);
  if (p && p.status === 'initiated') {
    run(`UPDATE payments SET status = 'timeout', completed_at = ? WHERE id = ?`, now(), p.id);
    audit('registration', p.registration_id, `Passerelle sans réponse (${transaction_ref}) — inscription conservée en attente`, null);
  }
}
