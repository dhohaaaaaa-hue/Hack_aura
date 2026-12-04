import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useApi, useTitle } from '../lib/hooks';
import { BackLink, Card, ErrorBox, Loading, PageHeader, useToast } from '../components/ui';
import { date, dateTime } from '../lib/format';

export default function ReviewForm() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<any>(`/reviews/${id}`);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [rec, setRec] = useState('');
  const [ca, setCa] = useState('');
  const [cc, setCc] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  useTitle('Évaluation');

  useEffect(() => {
    if (!data) return;
    const r = data.review;
    setScores(r.scores ?? Object.fromEntries(data.criteria.map((c: any) => [c.key, 10])));
    setRec(r.recommendation ?? ''); setCa(r.comment_authors ?? ''); setCc(r.comment_confidential ?? '');
  }, [data]);

  const overall = useMemo(() => data ? Math.round(data.criteria.reduce((s: number, c: any) => s + c.weight * (scores[c.key] ?? 0), 0) * 100) / 100 : 0, [scores, data]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const { review, submission: s, event: ev, criteria } = data;
  const locked = review.locked;

  async function save(submit: boolean) {
    setErrors({});
    try {
      const r = await api.put(`/reviews/${id}`, { scores, recommendation: rec || null, comment_authors: ca, comment_confidential: cc, submit });
      toast(submit ? `Évaluation remise — note globale ${r.overall} / 20` : 'Brouillon enregistré');
      reload();
    } catch (e) { setErrors((e as ApiError).fields); toast((e as ApiError).message, 'err'); }
  }

  return (
    <>
      <BackLink to="/reviews">Mes évaluations</BackLink>
      <PageHeader title={s.title} kicker={`${ev.title} · ${s.number}${s.version > 1 ? ` · version ${s.version}` : ''}`}>
        Vous intervenez en tant que <strong>{review.anon_label}</strong>. Échéance : {date(ev.review_deadline)}.
      </PageHeader>
      <div className="alert alert-info small" role="note">Double aveugle : cette fiche ne contient ni le nom ni l’affiliation des auteurs (filtrage effectué par le serveur). Ne cherchez pas à identifier les auteurs et signalez tout conflit d’intérêt au président du comité.</div>

      <div className="detail-grid">
        <Card title="Soumission anonymisée">
          <dl className="kv">
            <dt>Thème</dt><dd>{s.theme ?? '—'}</dd>
            <dt>Mots-clés</dt><dd>{s.keywords}</dd>
          </dl>
          <h3 className="h-small">Résumé</h3>
          <p className="abstract">{s.abstract}</p>
          {s.file_url && <a className="btn" href={s.file_url} target="_blank" rel="noopener">Ouvrir l’article (PDF)</a>}
          <p className="muted small">Lien sécurisé valable 10 minutes. Rechargez la page pour en obtenir un nouveau.</p>
        </Card>

        <Card title="Grille d’évaluation">
          {review.submitted_at && <p className="alert alert-ok small">Évaluation remise le {dateTime(review.submitted_at)}.{locked ? ' La décision a été rendue : elle n’est plus modifiable.' : ' Vous pouvez la modifier jusqu’à la décision.'}</p>}
          <form className="form" onSubmit={(e) => { e.preventDefault(); save(true); }}>
            <fieldset className="field" disabled={locked}>
              <legend>Critères (notés sur 20)</legend>
              {criteria.map((c: any) => (
                <div className="score-row" key={c.key}>
                  <label htmlFor={`s-${c.key}`}>{c.label} <span className="muted small">pondération {Math.round(c.weight * 100)} %</span></label>
                  <input type="range" min={0} max={20} step={0.5} value={scores[c.key] ?? 0} aria-hidden="true" tabIndex={-1}
                    onChange={(e) => setScores({ ...scores, [c.key]: Number(e.target.value) })} />
                  <input id={`s-${c.key}`} type="number" min={0} max={20} step={0.5} className="w-xs" value={scores[c.key] ?? ''}
                    onChange={(e) => setScores({ ...scores, [c.key]: e.target.value === '' ? NaN : Number(e.target.value) })} />
                </div>
              ))}
              {errors.scores && <p className="error">{errors.scores}</p>}
              <div className="overall"><span>Note globale (calculée)</span><strong>{Number.isNaN(overall) ? '—' : overall} / 20</strong></div>
            </fieldset>
            <fieldset className={`field${errors.recommendation ? ' has-error' : ''}`} disabled={locked}>
              <legend>Recommandation</legend>
              <div className="radio-row">
                {[['accept', 'Accepter'], ['minor_revision', 'Révision mineure'], ['reject', 'Refuser']].map(([k, l]) => (
                  <label className="choice" key={k}><input type="radio" name="rec" checked={rec === k} onChange={() => setRec(k)} /> {l}</label>
                ))}
              </div>
              {errors.recommendation && <p className="error">{errors.recommendation}</p>}
            </fieldset>
            <div className={`field${errors.comment_authors ? ' has-error' : ''}`}>
              <label htmlFor="ca">Commentaire aux auteurs</label>
              <textarea id="ca" rows={6} value={ca} onChange={(e) => setCa(e.target.value)} disabled={locked} aria-describedby="ca-hint" />
              <p className={errors.comment_authors ? 'error' : 'hint'} id="ca-hint">{errors.comment_authors || 'Transmis aux auteurs dans le rapport anonymisé.'}</p>
            </div>
            <div className="field">
              <label htmlFor="cc">Commentaire confidentiel au comité</label>
              <textarea id="cc" rows={3} value={cc} onChange={(e) => setCc(e.target.value)} disabled={locked} aria-describedby="cc-hint" />
              <p className="hint" id="cc-hint">Visible uniquement par le président et l’organisateur. Jamais transmis aux auteurs.</p>
            </div>
            {!locked && (
              <div className="row-actions">
                <button className="btn btn-primary">{review.submitted_at ? 'Mettre à jour l’évaluation' : 'Remettre l’évaluation'}</button>
                <button type="button" className="btn" onClick={() => save(false)}>Enregistrer le brouillon</button>
              </div>
            )}
          </form>
        </Card>
      </div>
    </>
  );
}
