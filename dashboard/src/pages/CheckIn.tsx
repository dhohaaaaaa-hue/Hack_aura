import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { api, ApiError } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { PageHeader } from '../components/ui';
import { dateTime } from '../lib/format';

type Result = { ok: boolean; already?: boolean; error?: string; registration?: any; code: string; at: string };

/** Extrait le code de vérification d'un QR Code (URL /verify/CODE) ou d'une saisie */
const extract = (text: string) => (text.match(/\/verify\/([A-Z0-9]+)/i)?.[1] ?? text).trim().toUpperCase();

export default function CheckIn() {
  useTitle('Contrôle des badges');
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<Result[]>([]);
  const [manual, setManual] = useState('');
  const [scanning, setScanning] = useState(false);
  const [camError, setCamError] = useState('');
  const scanner = useRef<Html5Qrcode | null>(null);
  const last = useRef<{ code: string; t: number }>({ code: '', t: 0 });

  async function check(raw: string) {
    const code = extract(raw);
    if (!code) return;
    if (last.current.code === code && Date.now() - last.current.t < 4000) return; // anti-rebond caméra
    last.current = { code, t: Date.now() };
    let r: Result;
    try {
      const d = await api.post('/checkin', { code });
      r = { ...d, code, at: new Date().toISOString() };
    } catch (e) {
      const err = e as ApiError;
      r = { ok: false, error: err.message, registration: err.data?.registration, code, at: new Date().toISOString() };
    }
    setResult(r);
    setHistory((h) => [r, ...h].slice(0, 20));
    if (navigator.vibrate) navigator.vibrate(r.ok ? 80 : [80, 60, 80]);
  }

  async function start() {
    setCamError('');
    try {
      scanner.current = new Html5Qrcode('qr-reader');
      await scanner.current.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (text) => check(text), () => {});
      setScanning(true);
    } catch (e) {
      setCamError('Caméra indisponible. Autorisez l’accès à la caméra ou saisissez le code manuellement.');
      setScanning(false);
    }
  }
  async function stop() {
    try { await scanner.current?.stop(); scanner.current?.clear(); } catch { /* déjà arrêté */ }
    setScanning(false);
  }
  useEffect(() => () => { scanner.current?.stop().catch(() => {}); }, []);

  function submitManual(e: FormEvent) { e.preventDefault(); last.current = { code: '', t: 0 }; check(manual); setManual(''); }

  return (
    <>
      <PageHeader title="Contrôle des badges">Scannez le QR Code du badge : le système confirme l’inscription et le paiement, puis pointe la présence.</PageHeader>
      <div className="checkin-grid">
        <section className="card">
          <div id="qr-reader" className={`qr-reader${scanning ? ' on' : ''}`} />
          {!scanning ? <button className="btn btn-primary btn-block" onClick={start}>Activer la caméra</button>
            : <button className="btn btn-block" onClick={stop}>Arrêter la caméra</button>}
          {camError && <p className="alert alert-warn small">{camError}</p>}
          <form onSubmit={submitManual} className="form inline-form">
            <label htmlFor="code" className="sr-only">Code du badge</label>
            <input id="code" className="mono" placeholder="Code imprimé sous le QR Code" value={manual} onChange={(e) => setManual(e.target.value)} autoComplete="off" autoCapitalize="characters" />
            <button className="btn">Vérifier</button>
          </form>
        </section>
        <section aria-live="assertive">
          {result ? (
            <div className={`scan-result ${result.ok ? 'ok' : 'bad'}`}>
              <p className="scan-verdict">{result.ok ? (result.already ? 'Déjà pointé — accès autorisé' : 'Accès autorisé') : 'Accès refusé'}</p>
              {result.registration && (
                <>
                  <p className="scan-name">{result.registration.name}</p>
                  <dl className="kv">
                    <dt>Catégorie</dt><dd>{result.registration.category}</dd>
                    <dt>Établissement</dt><dd>{result.registration.affiliation ?? '—'}</dd>
                    <dt>Manifestation</dt><dd>{result.registration.event}</dd>
                    <dt>Paiement</dt><dd>{result.registration.payment_status === 'paid' ? `Confirmé · ${result.registration.transaction_ref}` : 'Non confirmé'}</dd>
                    {result.registration.checked_in_at && <><dt>Pointé le</dt><dd>{dateTime(result.registration.checked_in_at)}</dd></>}
                  </dl>
                </>
              )}
              {result.error && <p>{result.error}</p>}
              <p className="mono small">{result.code}</p>
            </div>
          ) : <div className="scan-result idle"><p>En attente d’un scan…</p></div>}
          {history.length > 0 && (
            <table className="table table-compact">
              <caption className="sr-only">Derniers contrôles</caption>
              <thead><tr><th>Heure</th><th>Participant</th><th>Résultat</th></tr></thead>
              <tbody>{history.map((h, i) => <tr key={i}><td className="nowrap">{new Date(h.at).toLocaleTimeString('fr-FR')}</td><td>{h.registration?.name ?? h.code}</td>
                <td className={h.ok ? 'text-ok' : 'text-err'}>{h.ok ? (h.already ? 'Déjà pointé' : 'Autorisé') : 'Refusé'}</td></tr>)}</tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
