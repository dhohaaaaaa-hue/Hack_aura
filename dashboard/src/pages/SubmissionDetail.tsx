import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTitle } from '../lib/hooks';
import { AuditLog, BackLink, Card, ErrorBox, Loading, PageHeader, Status, Timeline, useToast } from '../components/ui';
import { dateTime } from '../lib/format';

export default function SubmissionDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<any>(`/submissions/${id}`);
  const [file, setFile] = useState<File | null>(null);
  useTitle(data?.submission?.number ?? 'Soumission');
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const s = data.submission;
  const isAuthor = !s.can_decide || s.authors.some((a: any) => a.email === user?.email);

  async function upload(e: FormEvent, kind: 'revision' | 'final') {
    e.preventDefault();
    if (!file) { toast('Choisissez un fichier PDF', 'err'); return; }
    const fd = new FormData(); fd.set('file', file);
    try {
      const r = await api.post(`/submissions/${s.id}/${kind}`, fd);
      toast(kind === 'revision' ? 'Version révisée déposée et liée à la soumission d’origine' : 'Version finale déposée');
      if (kind === 'revision' && r.id) window.location.href = `/dashboard/submissions/${r.id}`; else reload();
    } catch (err) { toast((err as ApiError).message, 'err'); }
  }

  return (
    <>
      <BackLink to="/submissions">Mes soumissions</BackLink>
      <PageHeader title={s.title} kicker={`${s.event_title} · ${s.number}${s.version > 1 ? ` · version ${s.version}` : ''}`}
        actions={<><a className="btn" href={s.ack} target="_blank" rel="noopener">Accusé de réception</a>{s.file_url && <a className="btn" href={s.file_url} target="_blank" rel="noopener">Mon article (PDF)</a>}</>}>
        <Status status={s.status} label={s.status_label} />
      </PageHeader>

      <div className="detail-grid">
        <div className="stack-lg">
          {s.decision && (
            <Card title="Décision du comité" className={s.decision === 'accepted' ? 'card-ok' : s.decision === 'rejected' ? 'card-err' : 'card-attention'}>
              <p className="big-number">{s.decision_label}</p>
              <p className="muted small">Notifiée le {dateTime(s.decision_at)}</p>
              {s.report_url && <a className="btn btn-sm" href={s.report_url} target="_blank" rel="noopener">Rapport d’évaluation anonymisé (PDF)</a>}
            </Card>
          )}
          {s.reviews && s.reviews.length > 0 && !s.can_decide && (
            <Card title="Rapport d’évaluation">
              {s.reviews.map((r: any) => (
                <div className="review-card" key={r.anon_label}>
                  <div className="review-card-head"><strong>{r.anon_label}</strong><span>{r.overall} / 20</span></div>
                  <table className="scores"><tbody>{s.criteria.map((c: any) => <tr key={c.key}><th>{c.label}</th><td>{r.scores?.[c.key]}</td></tr>)}</tbody></table>
                  <p className="small pre">{r.comment_authors}</p>
                </div>
              ))}
            </Card>
          )}
          {isAuthor && s.status === 'minor_revision' && (
            <Card title="Déposer la version révisée" className="card-attention">
              <form onSubmit={(e) => upload(e, 'revision')} className="form">
                <p className="small">Tenez compte des commentaires des évaluateurs. La nouvelle version sera liée à la soumission d’origine et soumise au président.</p>
                <input type="file" accept="application/pdf" aria-label="Version révisée (PDF)" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <button className="btn btn-primary">Déposer la version révisée</button>
              </form>
            </Card>
          )}
          {isAuthor && s.status === 'accepted' && (
            <Card title="Version finale (actes)">
              <form onSubmit={(e) => upload(e, 'final')} className="form">
                <p className="small">Déposez la version définitive, intégrée au livre d’actes.</p>
                <input type="file" accept="application/pdf" aria-label="Version finale (PDF)" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <button className="btn btn-primary">Déposer la version finale</button>
              </form>
            </Card>
          )}
          <Card title="Soumission">
            <dl className="kv">
              <dt>Thème</dt><dd>{s.theme}</dd>
              <dt>Auteurs</dt><dd>{s.authors.map((a: any) => <div key={a.position}>{a.full_name} — <span className="muted">{a.affiliation}</span></div>)}</dd>
              <dt>Mots-clés</dt><dd>{s.keywords}</dd>
              <dt>Déposée le</dt><dd>{dateTime(s.created_at)}</dd>
              {s.versions.length > 1 && <><dt>Versions</dt><dd>{s.versions.map((v: any) => <div key={v.id}><Link to={`/submissions/${v.id}`}>{v.number}</Link> <span className="muted small">v{v.version} · {dateTime(v.created_at)}</span></div>)}</dd></>}
            </dl>
            <h3 className="h-small">Résumé</h3>
            <p className="abstract">{s.abstract}</p>
          </Card>
        </div>
        <div className="stack-lg">
          <Card title="Suivi (W2)"><Timeline steps={s.timeline.steps} /></Card>
          <Card title="Journal"><AuditLog log={s.timeline.log} /></Card>
        </div>
      </div>
    </>
  );
}
