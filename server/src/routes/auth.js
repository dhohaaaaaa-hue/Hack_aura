import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, run } from '../db.js';
import { setSession, clearSession, publicUser, requireAuth } from '../auth.js';
import { audit } from '../services/audit.js';

const r = Router();
const MATRICULE = /^(19|20)\d{2}\d{8}$/;          // année + 8 chiffres
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Page de connexion unique : matricule étudiant OU e-mail
r.post('/login', (req, res) => {
  const login = String(req.body?.login || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!MATRICULE.test(login) && !EMAIL.test(login)) {
    return res.status(400).json({ error: 'Saisissez votre matricule (année + 8 chiffres) ou votre adresse e-mail.' });
  }
  const u = one('SELECT * FROM users WHERE lower(login) = ? AND active = 1', login);
  if (!u || !u.password_hash || !bcrypt.compareSync(password, u.password_hash)) {
    return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
  }
  setSession(res, u);
  res.json({ user: publicUser(u) });
});

r.post('/logout', (_req, res) => { clearSession(res); res.json({ ok: true }); });
r.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

// Création d'un compte auteur externe (les participants s'inscrivent, eux, sans compte)
r.post('/signup', (req, res) => {
  const { first_name, last_name, email, password, institution } = req.body || {};
  const mail = String(email || '').trim().toLowerCase();
  if (!first_name || !last_name || !EMAIL.test(mail) || String(password || '').length < 8 || !institution) {
    return res.status(400).json({ error: 'Tous les champs sont requis (mot de passe : 8 caractères minimum).' });
  }
  if (one('SELECT id FROM users WHERE lower(login) = ?', mail)) return res.status(409).json({ error: 'Un compte existe déjà pour cette adresse.' });
  const inst = findOrCreateInstitution(institution);
  const info = run(`INSERT INTO users (login, email, password_hash, first_name, last_name, role, institution_id) VALUES (?,?,?,?,?, 'external', ?)`,
    mail, mail, bcrypt.hashSync(password, 10), first_name.trim(), last_name.trim(), inst.id);
  const u = one('SELECT * FROM users WHERE id = ?', info.lastInsertRowid);
  audit('user', u.id, 'Création de compte externe', u);
  setSession(res, u);
  res.status(201).json({ user: publicUser(u) });
});

// Invitation d'un membre externe du comité (EV-03)
r.get('/invitation/:token', (req, res) => {
  const u = one('SELECT * FROM users WHERE invite_token = ?', req.params.token);
  if (!u) return res.status(404).json({ error: 'Invitation invalide ou déjà utilisée.' });
  const events = one(`SELECT group_concat(e.title, ' ; ') AS t FROM committee_members c JOIN events e ON e.id = c.event_id WHERE c.user_id = ?`, u.id);
  res.json({ user: publicUser(u), events: events?.t ?? '' });
});
r.post('/invitation/:token', (req, res) => {
  const u = one('SELECT * FROM users WHERE invite_token = ?', req.params.token);
  if (!u) return res.status(404).json({ error: 'Invitation invalide ou déjà utilisée.' });
  const pwd = String(req.body?.password || '');
  if (pwd.length < 8) return res.status(400).json({ error: 'Mot de passe : 8 caractères minimum.' });
  run('UPDATE users SET password_hash = ?, invite_token = NULL WHERE id = ?', bcrypt.hashSync(pwd, 10), u.id);
  run(`UPDATE committee_members SET accepted_at = datetime('now') WHERE user_id = ? AND accepted_at IS NULL`, u.id);
  audit('user', u.id, 'Invitation acceptée', u);
  setSession(res, u);
  res.json({ user: publicUser(one('SELECT * FROM users WHERE id = ?', u.id)) });
});

export function findOrCreateInstitution(name) {
  const clean = String(name).trim();
  const found = one('SELECT * FROM institutions WHERE lower(name) = lower(?) OR lower(code) = lower(?)', clean, clean);
  if (found) return found;
  const code = clean.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 8) + '-' + Date.now().toString(36).slice(-4).toUpperCase();
  const info = run('INSERT INTO institutions (code, name) VALUES (?,?)', code, clean);
  return one('SELECT * FROM institutions WHERE id = ?', info.lastInsertRowid);
}

export default r;
