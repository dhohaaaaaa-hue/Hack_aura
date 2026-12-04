import crypto from 'node:crypto';
import { config } from '../config.js';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomCode(len = 10) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (const b of bytes) s += ALPHA[b % ALPHA.length];
  return s;
}

const hmac = (data) => crypto.createHmac('sha256', config.urlSecret).update(data).digest('base64url');

/** URL signée et temporaire pour servir un PDF (exigence de confidentialité). */
export function signFileUrl(key, ttl = config.signedUrlTtl) {
  const exp = Math.floor(Date.now() / 1000) + ttl;
  return `/files/${encodeURIComponent(key)}?exp=${exp}&sig=${hmac(`${key}|${exp}`)}`;
}
export function verifyFileSig(key, exp, sig) {
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  const expected = hmac(`${key}|${exp}`);
  return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

/** Signature des webhooks de la passerelle simulée. */
export const signWebhook = (payload) => hmac('webhook|' + payload);
export function verifyWebhook(payload, sig) {
  const expected = signWebhook(payload);
  return typeof sig === 'string' && expected.length === sig.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}
