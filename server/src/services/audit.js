import { run, all } from '../db.js';

export function audit(entity, entityId, action, actor, details = null) {
  const label = actor ? `${actor.first_name} ${actor.last_name}` : 'Système';
  run(
    'INSERT INTO audit_log (entity, entity_id, action, actor_id, actor_label, details) VALUES (?,?,?,?,?,?)',
    entity, entityId, action, actor?.id ?? null, label,
    details == null ? null : typeof details === 'string' ? details : JSON.stringify(details),
  );
}

export function history(entity, entityId) {
  return all('SELECT id, action, actor_label, details, created_at FROM audit_log WHERE entity = ? AND entity_id = ? ORDER BY id', entity, entityId);
}
