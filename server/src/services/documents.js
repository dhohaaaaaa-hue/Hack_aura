import { one, run } from '../db.js';
import { randomCode } from './security.js';

/** Retourne (ou crée) le code de vérification QR d'un document. Idempotent. */
export function documentCode(type, targetType, targetId) {
  const existing = one('SELECT code FROM documents WHERE type = ? AND target_type = ? AND target_id = ?', type, targetType, targetId);
  if (existing) return existing.code;
  const code = randomCode(10);
  run('INSERT INTO documents (type, target_type, target_id, code) VALUES (?,?,?,?)', type, targetType, targetId, code);
  return code;
}

export const docLink = (code) => `/docs/${code}.pdf`;
