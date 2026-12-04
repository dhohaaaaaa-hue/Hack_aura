import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { one } from './db.js';

const COOKIE = 'r6_session';

export const ROLE_CODES = {
  student: 'A1', teacher: 'A2', ats: 'A3', dept: 'N1', dean: 'N2', rector: 'N3',
  lab_director: 'N4', external: 'EXT', admin: 'ADM',
};

export const ROLE_LABELS = {
  student: 'Étudiant', teacher: 'Enseignant', ats: 'Personnel ATS', dept: 'Chef de département',
  dean: 'Doyen (faculté)', rector: 'Rectorat', lab_director: 'Directeur de laboratoire',
  external: 'Membre externe', admin: 'Administrateur',
};

export function publicUser(u) {
  if (!u) return null;
  const inst = u.institution_id ? one('SELECT name FROM institutions WHERE id = ?', u.institution_id) : null;
  const unit = u.unit_id ? one('SELECT name FROM units WHERE id = ?', u.unit_id) : null;
  return {
    id: u.id, login: u.login, email: u.email, first_name: u.first_name, last_name: u.last_name,
    role: u.role, role_code: ROLE_CODES[u.role], role_label: ROLE_LABELS[u.role], title: u.title,
    institution: inst?.name ?? null, institution_id: u.institution_id, unit: unit?.name ?? null,
    unit_id: u.unit_id, enrollment_year: u.enrollment_year, level: u.level,
  };
}

export function setSession(res, user) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '12h' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 12 * 3600 * 1000 });
}
export const clearSession = (res) => res.clearCookie(COOKIE);

/** Charge l'utilisateur depuis le cookie (facultatif). */
export function authenticate(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, config.jwtSecret);
      const u = one('SELECT * FROM users WHERE id = ? AND active = 1', sub);
      if (u) req.user = u;
    } catch { /* jeton invalide : session anonyme */ }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Accès refusé pour votre profil' });
  next();
};
