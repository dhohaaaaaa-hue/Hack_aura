// Contrôle des droits côté serveur (matrice RBAC du CDC v6).
import { one } from './db.js';

export const ORGANIZER_ROLES = ['teacher', 'lab_director'];
export const OVERSIGHT_ROLES = ['dept', 'dean', 'rector', 'ats', 'admin'];

export function facultyOf(unitId) {
  let u = unitId ? one('SELECT * FROM units WHERE id = ?', unitId) : null;
  while (u && u.kind !== 'faculty') u = u.parent_id ? one('SELECT * FROM units WHERE id = ?', u.parent_id) : null;
  return u?.id ?? null;
}
export function departmentOf(unitId) {
  let u = unitId ? one('SELECT * FROM units WHERE id = ?', unitId) : null;
  while (u && u.kind !== 'department') u = u.parent_id ? one('SELECT * FROM units WHERE id = ?', u.parent_id) : null;
  return u?.id ?? null;
}

export function committeeRole(user, eventId) {
  if (!user) return null;
  return one('SELECT role FROM committee_members WHERE event_id = ? AND user_id = ?', eventId, user.id)?.role ?? null;
}

/** ✓ : organisateur, ou directeur du laboratoire porteur (mêmes droits). */
export function canManageEvent(user, ev) {
  if (!user || !ev) return false;
  if (user.role === 'admin') return true;
  if (ev.organizer_id === user.id) return true;
  return user.role === 'lab_director' && user.unit_id && user.unit_id === ev.unit_id;
}

/** Lecture de l'espace d'administration de l'événement (◎ pour N1, A3 ; ✓ N2/N3 dans leur périmètre). */
export function canViewEvent(user, ev) {
  if (canManageEvent(user, ev)) return true;
  if (!user) return false;
  switch (user.role) {
    case 'rector': case 'ats': case 'admin': return ev.status !== 'draft';
    case 'dean': return ev.status !== 'draft' && facultyOf(ev.unit_id) === facultyOf(user.unit_id);
    case 'dept': return ev.status !== 'draft' && departmentOf(ev.unit_id) === user.unit_id;
    default: return committeeRole(user, ev.id) === 'president';
  }
}

/** Président du comité ou organisateur : décisions et pilotage de l'évaluation. */
export function canChairEvent(user, ev) {
  return canManageEvent(user, ev) || committeeRole(user, ev.id) === 'president';
}
