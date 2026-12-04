import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTitle } from '../lib/hooks';

const MATRICULE = /^(19|20)\d{2}\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEMO = [
  ['Directeur de laboratoire (N4) — organisateur', 'k.benali@univ-demo.dz'],
  ['Enseignante (A2) — présidente du comité', 'a.haddad@univ-demo.dz'],
  ['Enseignant (A2) — évaluateur', 'y.mansouri@univ-demo.dz'],
  ['Évaluateur externe', 'm.taleb@uhp-demo.dz'],
  ['Auteure externe', 's.laurent@ims-demo.org'],
  ['Doyen (N2)', 'r.bouzid@univ-demo.dz'],
  ['Rectorat (N3)', 'l.amrani@univ-demo.dz'],
  ['Chef de département (N1)', 'n.ferhat@univ-demo.dz'],
  ['Personnel ATS (A3)', 's.kaci@univ-demo.dz'],
  ['Étudiante (A1)', '202348291037'],
];

export default function Login() {
  useTitle('Connexion');
  const { user, setUser } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = params.get('next') || '/';

  if (user) return <Navigate to={next} replace />;

  const id = login.trim();
  const kind = MATRICULE.test(id) ? `Matricule étudiant — promotion ${id.slice(0, 4)}` : EMAIL.test(id) ? 'Adresse e-mail' : '';
  const formatError = id && !kind && (/^\d+$/.test(id) ? 'Un matricule comporte 12 chiffres : l’année d’inscription suivie de 8 chiffres.' : !id.includes('@') ? '' : 'Adresse e-mail incomplète.');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!kind) { setError('Saisissez votre matricule (année + 8 chiffres) ou votre adresse e-mail.'); return; }
    setBusy(true);
    try {
      const { user: u } = await api.post('/auth/login', { login: id, password });
      setUser(u);
      if (next.startsWith('/verify') || next.startsWith('/e/')) window.location.href = next;
      else nav(next, { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <a href="/" className="auth-brand"><span className="mark" aria-hidden="true">R6</span><span><strong>Université de démonstration</strong><small>Manifestations scientifiques</small></span></a>
        <h1>Connexion</h1>
        <p className="muted">Un seul accès pour tous les profils : étudiants, enseignants, comités, faculté, rectorat et personnels.</p>
        <form onSubmit={submit} noValidate className="form">
          {error && <div className="alert alert-err" role="alert">{error}</div>}
          <div className={`field${formatError ? ' has-error' : ''}`}>
            <label htmlFor="login">Matricule ou adresse e-mail</label>
            <input id="login" autoComplete="username" autoFocus value={login} onChange={(e) => setLogin(e.target.value)}
              placeholder="202348291037 ou prenom.nom@univ-demo.dz" aria-describedby="login-hint" inputMode={/^\d/.test(login) ? 'numeric' : 'email'} />
            <p className={formatError ? 'error' : 'hint'} id="login-hint">{formatError || kind || 'Étudiants : matricule (année d’inscription + 8 chiffres). Personnels : adresse e-mail.'}</p>
          </div>
          <div className="field">
            <label htmlFor="password">Mot de passe</label>
            <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        </form>
        <div className="auth-links">
          <p>Auteur externe sans compte ? <Link to="/signup">Créer un compte auteur</Link></p>
          <p className="muted small">Pour assister à une manifestation, aucun compte n’est nécessaire : <a href="/">inscrivez-vous depuis sa page publique</a>.</p>
        </div>
      </div>
      <aside className="auth-demo" aria-label="Comptes de démonstration">
        <h2>Comptes de démonstration</h2>
        <p className="muted small">Mot de passe commun : <span className="mono">demo1234</span>. Cliquez pour remplir.</p>
        <ul>
          {DEMO.map(([label, l]) => (
            <li key={l}><button type="button" onClick={() => { setLogin(l); setPassword('demo1234'); }}>
              <span>{label}</span><span className="mono">{l}</span></button></li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
