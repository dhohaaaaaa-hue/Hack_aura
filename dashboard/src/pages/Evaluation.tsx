import { Fragment, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useApi, useTitle } from '../lib/hooks';
import { BackLink, Card, Empty, ErrorBox, Loading, PageHeader, Stat, Status, useToast } from '../components/ui';
import { date, dateTime, RECOMMENDATION } from '../lib/format';

const STATUS_LABEL: Record<string, string> = {
  submitted: 'Reçue', under_review: 'En évaluation', reviewed: 'Évaluée', accepted: 'Acceptée', rejected: 'Refusée',
  minor_revision: 'Révision mineure', revised: 'Version révisée', final: 'Version finale',
};

export default function Evaluation() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<any>(`/events/${id}/evaluation`);
  const [open, setOpen] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [filter, setFilter] = useState('all');
  useTitle('Tableau de bord du président');
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const ev = data.event;
  const subs: any[] = data.submissions;
  const pendingReviews = subs.reduce((n, s) => n + s.reviews.filter((r: any) => !r.submitted_at).length, 0);
  const totalReviews = subs.reduce((n, s) => n + s.reviews.length, 0);
  const decided = subs.filter((s) => ['accepted', 'rejected', 'minor_revision', 'final'].includes(s.status)).length;
  const shown = subs.filter((s) => filter === 'all' || (filter === 'todo' && ['reviewed', 'revised', 'under_review'].includes(s.status)) || (filter === 'decided' && ['accepted', 'rejected', 'minor_revision', 'final'].includes(s.status)));

  async function assign() {
    const early = ev.cfp_state === 'open';
    if (early && !confirm('L’appel est encore ouvert. Clôturer maintenant et assigner les évaluateurs ? Les nouvelles soumissions seront refusées.')) return;
    try {
      const r = await api.post(`/events/${id}/assign`, { force: early });
      toast(`${r.created} évaluation(s) assignée(s)${r.warnings.length ? ` — ${r.warnings.length} alerte(s)` : ''}`);
      r.warnings.forEach((w: string) => toast(w, 'err'));
      reload();
    } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  async function decide(s: any, decision: string) {
    const label = { accepted: 'accepter', rejected: 'refuser', minor_revision: 'demander une révision mineure pour' }[decision];
    if (!confirm(`Confirmer : ${label} « ${s.title} » ? L’auteur sera notifié avec le rapport anonymisé.`)) return;
    try {
      await api.post(`/submissions/${s.id}/decision`, { decision });
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 409 && err.data?.pending) {
        if (!confirm(`${err.message}. Décider malgré tout ?`)) return;
        await api.post(`/submissions/${s.id}/decision`, { decision, force: true });
      } else { toast(err.message, 'err'); return; }
    }
    toast('Décision enregistrée et notifiée à l’auteur');
    setOpen(null);
    reload();
  }
  async function remind(reviewId: number) {
    try { await api.post(`/reviews/${reviewId}/remind`); toast('Relance envoyée'); reload(); } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  async function remindAll() {
    try { const r = await api.post(`/events/${id}/remind-late`); toast(`${r.reminded} évaluateur(s) relancé(s)`); reload(); } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  async function toggle(s: any) {
    if (open === s.id) { setOpen(null); return; }
    setOpen(s.id); setDetail(null);
    setDetail((await api.get(`/submissions/${s.id}`)).submission);
  }

  return (
    <>
      <BackLink to={`/events/${id}`}>{ev.title}</BackLink>
      <PageHeader title="Tableau de bord du président" kicker="Comité scientifique"
        actions={<>
          {!ev.assignment_done && <button className="btn btn-primary" onClick={assign}>{ev.cfp_state === 'open' ? 'Clôturer l’appel et assigner' : 'Assigner les évaluateurs'}</button>}
          {ev.assignment_done && <button className="btn" onClick={assign}>Compléter l’assignation</button>}
          {pendingReviews > 0 && <button className="btn" onClick={remindAll}>Relancer les évaluateurs en retard</button>}
        </>}>
        Appel {ev.cfp_state === 'open' ? `ouvert jusqu’au ${date(ev.cfp_deadline)}` : 'clos'} · évaluations attendues avant le {date(ev.review_deadline)} · {ev.reviewers_per_submission} évaluateurs par soumission
      </PageHeader>

      <div className="stats-row">
        <Stat label="Soumissions" value={subs.length} />
        <Stat label="Évaluations remises" value={`${totalReviews - pendingReviews}/${totalReviews}`} hint={totalReviews ? `${Math.round(((totalReviews - pendingReviews) / totalReviews) * 100)} %` : 'non assignées'} />
        <Stat label="Décisions" value={`${decided}/${subs.length}`} />
        <Stat label="Acceptées" value={subs.filter((s) => ['accepted', 'final'].includes(s.status)).length} />
      </div>
      {data.review_deadline_passed && pendingReviews > 0 && <div className="alert alert-warn">La date limite d’évaluation est dépassée : {pendingReviews} évaluation(s) en retard.</div>}

      <Card title="Soumissions" actions={
        <div className="segmented">
          {[['all', 'Toutes'], ['todo', 'À décider'], ['decided', 'Décidées']].map(([k, l]) => <button key={k} className={filter === k ? 'active' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>}>
        {shown.length === 0 ? <Empty>Aucune soumission.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>N°</th><th>Soumission</th><th>Évaluations</th><th className="num">Moyenne /20</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <Fragment key={s.id}>
                    <tr className={open === s.id ? 'row-open' : ''}>
                      <td className="mono small nowrap">{s.number}</td>
                      <td><strong>{s.title}</strong><div className="muted small">{s.authors.map((a: any) => `${a.full_name} (${a.affiliation})`).join(', ')}{s.theme ? ` · ${s.theme}` : ''}</div></td>
                      <td>
                        <div className="review-pills">
                          {s.reviews.length === 0 && <span className="muted small">Non assignée</span>}
                          {s.reviews.map((r: any) => (
                            <span key={r.id} className={`pill ${r.submitted_at ? 'pill-done' : r.late ? 'pill-late' : ''}`} title={`${r.anon_label} — ${r.reviewer} (${r.reviewer_institution})`}>
                              {r.anon_label.replace('Évaluateur ', '')} · {r.submitted_at ? `${r.overall}` : r.late ? 'retard' : 'attente'}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="num"><strong>{s.average ?? '—'}</strong></td>
                      <td><Status status={s.status} label={STATUS_LABEL[s.status]} /></td>
                      <td className="num"><button className="btn btn-sm" aria-expanded={open === s.id} onClick={() => toggle(s)}>{open === s.id ? 'Fermer' : 'Examiner'}</button></td>
                    </tr>
                    {open === s.id && (
                      <tr className="row-detail"><td colSpan={6}>
                        {!detail ? <Loading /> : (
                          <div className="review-detail">
                            <div className="review-cards">
                              {detail.reviews.map((r: any) => (
                                <div key={r.id} className="review-card">
                                  <div className="review-card-head">
                                    <strong>{r.anon_label}</strong>
                                    <span className="muted small">{r.reviewer} · {r.reviewer_institution}</span>
                                  </div>
                                  {r.submitted_at ? (
                                    <>
                                      <table className="scores"><tbody>
                                        {detail.criteria.map((c: any) => <tr key={c.key}><th>{c.label} <span className="muted">×{c.weight}</span></th><td>{r.scores?.[c.key]}</td></tr>)}
                                        <tr className="total"><th>Note globale</th><td>{r.overall} / 20</td></tr>
                                      </tbody></table>
                                      <p className="small"><strong>Recommandation :</strong> {RECOMMENDATION[r.recommendation]}</p>
                                      <p className="small"><strong>Aux auteurs :</strong> {r.comment_authors}</p>
                                      {r.comment_confidential && <p className="small confidential"><strong>Confidentiel (comité) :</strong> {r.comment_confidential}</p>}
                                      <p className="muted small">Remise le {dateTime(r.submitted_at)}</p>
                                    </>
                                  ) : (
                                    <>
                                      <p className="muted small">Évaluation non remise{r.reminders ? ` · ${r.reminders} relance(s)` : ''}.</p>
                                      <button className="btn btn-sm" onClick={() => remind(r.id)}>Relancer</button>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                            <div className="decision-bar">
                              <a href={detail.file_url} target="_blank" rel="noopener" className="btn btn-ghost btn-sm">Article (PDF)</a>
                              {['under_review', 'reviewed', 'revised', 'submitted'].includes(s.status) ? (
                                <>
                                  <span className="muted small">Décision :</span>
                                  <button className="btn btn-sm btn-ok" onClick={() => decide(s, 'accepted')}>Accepter</button>
                                  {s.status !== 'revised' && <button className="btn btn-sm" onClick={() => decide(s, 'minor_revision')}>Révision mineure</button>}
                                  <button className="btn btn-sm btn-danger" onClick={() => decide(s, 'rejected')}>Refuser</button>
                                </>
                              ) : <span className="small">Décision rendue le {dateTime(s.decision_at)}</span>}
                            </div>
                          </div>
                        )}
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Charge des évaluateurs">
        <table className="table table-compact">
          <thead><tr><th>Évaluateur</th><th>Établissement</th><th className="num">Assignées</th><th className="num">Remises</th></tr></thead>
          <tbody>{data.reviewers.map((r: any) => <tr key={r.id}><td>{r.name}</td><td>{r.institution}</td><td className="num">{r.assigned}</td><td className="num">{r.done ?? 0}</td></tr>)}</tbody>
        </table>
      </Card>
    </>
  );
}
