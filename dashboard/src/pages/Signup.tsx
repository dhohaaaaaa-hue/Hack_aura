import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTitle } from '../lib/hooks';

export default function Signup() {
  useTitle('Compte auteur externe');
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ first_name: '', last_name: '', email: '', institution: '', password: '' });
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    try { const { user } = await api.post('/auth/signup', f); setUser(user); nav('/submissions'); } catch (err) { setError((err as ApiError).message); }
  }
  return (
    <div className="auth-page single">
      <div className="auth-panel">
        <Link to="/login" className="back">← Connexion</Link>
        <h1>Créer un compte auteur</h1>
        <p className="muted">Réservé aux auteurs extérieurs à l’université. Les étudiants et personnels utilisent leur matricule ou leur e-mail institutionnel.</p>
        <form onSubmit={submit} className="form">
          {error && <div className="alert alert-err" role="alert">{error}</div>}
          <div className="grid-2">
            <div className="field"><label htmlFor="fn">Prénom</label><input id="fn" required value={f.first_name} onChange={set('first_name')} autoComplete="given-name" /></div>
            <div className="field"><label htmlFor="ln">Nom</label><input id="ln" required value={f.last_name} onChange={set('last_name')} autoComplete="family-name" /></div>
          </div>
          <div className="field"><label htmlFor="em">Adresse e-mail</label><input id="em" type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></div>
          <div className="field"><label htmlFor="in">Établissement</label><input id="in" required value={f.institution} onChange={set('institution')} autoComplete="organization" /></div>
          <div className="field"><label htmlFor="pw">Mot de passe</label><input id="pw" type="password" minLength={8} required value={f.password} onChange={set('password')} autoComplete="new-password" />
            <p className="hint">8 caractères minimum.</p></div>
          <button className="btn btn-primary btn-block">Créer mon compte</button>
        </form>
      </div>
    </div>
  );
}
