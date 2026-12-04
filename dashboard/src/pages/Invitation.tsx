import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTitle } from '../lib/hooks';
import { Loading } from '../components/ui';

export default function Invitation() {
  useTitle('Invitation au comité scientifique');
  const { token } = useParams();
  const { data, error } = useApi<any>(`/auth/invitation/${token}`);
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try { const { user } = await api.post(`/auth/invitation/${token}`, { password: pwd }); setUser(user); nav('/reviews'); } catch (x) { setErr((x as ApiError).message); }
  }
  return (
    <div className="auth-page single">
      <div className="auth-panel">
        <h1>Invitation au comité scientifique</h1>
        {error ? <div className="alert alert-err">{error.message}</div> : !data ? <Loading /> : (
          <>
            <p>Bonjour {data.user.first_name} {data.user.last_name}, vous êtes invité(e) à rejoindre le comité scientifique de :</p>
            <p><strong>{data.events}</strong></p>
            <p className="muted">Votre identifiant de connexion sera votre adresse e-mail : <span className="mono">{data.user.login}</span>. Choisissez un mot de passe pour activer votre espace.</p>
            <form onSubmit={submit} className="form">
              {err && <div className="alert alert-err" role="alert">{err}</div>}
              <div className="field"><label htmlFor="pw">Mot de passe</label><input id="pw" type="password" minLength={8} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" /></div>
              <button className="btn btn-primary btn-block">Activer mon espace</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
