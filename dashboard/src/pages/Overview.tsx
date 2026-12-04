import { Link } from 'react-router-dom';
import { useAuth, isOrganizer } from '../lib/auth';
import { useApi, useTitle } from '../lib/hooks';
import { Card, Empty, ErrorBox, Loading, PageHeader, Stat, Status } from '../components/ui';
import { date, EVENT_TYPES, money } from '../lib/format';

type Ev = { id: number; title: string; status: string; status_label: string; start_date: string; slug: string; type: string; stats?: any };

export default function Overview() {
  useTitle('Vue d’ensemble');
  const { user } = useAuth();
  const { data, error, loading } = useApi<any>('/overview');
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const g = data.global;
  const hour = new Date().getHours();

  return (
    <>
      <PageHeader title={`${hour < 18 ? 'Bonjour' : 'Bonsoir'}, ${user!.first_name}`} kicker={`${user!.role_label} · ${user!.unit ?? user!.institution ?? ''}`}
        actions={isOrganizer(user) && <Link className="btn btn-primary" to="/events/new">Proposer une manifestation</Link>} />

      {data.pending_validation.length > 0 && (
        <Card title={`Dossiers en attente de votre ${user!.role === 'dean' ? 'avis (N2)' : 'validation (N3)'}`} className="card-attention">
          <ul className="list">
            {data.pending_validation.map((e: Ev) => (
              <li key={e.id}><Link to={`/events/${e.id}`}><strong>{e.title}</strong></Link>
                <span className="muted">{EVENT_TYPES[e.type]} · {date(e.start_date)}</span></li>
            ))}
          </ul>
        </Card>
      )}

      {g && (
        <div className="stats-row">
          <Stat label="Manifestations" value={g.events_total} hint={`${g.events_by_status.published} publiée(s)`} />
          <Stat label="En validation" value={g.events_by_status.submitted + g.events_by_status.n2_approved} hint={`${g.events_by_status.submitted} N2 · ${g.events_by_status.n2_approved} N3`} />
          <Stat label="Budget alloué" value={money(g.budget_allocated)} hint={`demandé : ${money(g.budget_requested)}`} />
          <Stat label="Étudiants / enseignants" value={`${g.students} / ${g.staff}`} hint={<Link to="/directory">Annuaire</Link>} />
        </div>
      )}

      {(data.reviews.pending > 0 || data.chairing.length > 0) && (
        <div className="grid-2-cols">
          {data.reviews.total > 0 && (
            <Card title="Évaluations">
              <p className="big-number">{data.reviews.pending}<span> en attente sur {data.reviews.total}</span></p>
              <Link className="btn btn-sm" to="/reviews">Ouvrir mes évaluations</Link>
            </Card>
          )}
          {data.chairing.map((e: Ev) => (
            <Card key={e.id} title="Présidence du comité">
              <p><strong>{e.title}</strong></p>
              <p className="muted">{e.stats.submissions} soumission(s) · {e.stats.reviewsDone}/{e.stats.reviewsAssigned} évaluations remises · {e.stats.accepted} acceptée(s)</p>
              <Link className="btn btn-sm" to={`/events/${e.id}/evaluation`}>Tableau de bord du président</Link>
            </Card>
          ))}
        </div>
      )}

      {data.managed.length > 0 && (
        <Card title="Mes manifestations" actions={<Link to="/events" className="small">Tout voir</Link>}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Manifestation</th><th>Statut</th><th className="num">Soumissions</th><th className="num">Inscrits</th><th className="num">Payés</th><th className="num">Recettes</th></tr></thead>
              <tbody>
                {data.managed.map((e: Ev) => (
                  <tr key={e.id}>
                    <td><Link to={`/events/${e.id}`}>{e.title}</Link><div className="muted small">{EVENT_TYPES[e.type]} · {date(e.start_date)}</div></td>
                    <td><Status status={e.status} label={e.status_label} /></td>
                    <td className="num">{e.stats.submissions}</td><td className="num">{e.stats.registered}</td>
                    <td className="num">{e.stats.paid}</td><td className="num">{money(e.stats.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid-2-cols">
        <Card title="Manifestations ouvertes">
          {data.upcoming.length ? (
            <ul className="list">
              {data.upcoming.map((e: Ev) => (
                <li key={e.id}><a href={`/e/${e.slug}`}>{e.title}</a><span className="muted">{EVENT_TYPES[e.type]} · {date(e.start_date)}</span></li>
              ))}
            </ul>
          ) : <Empty>Aucune manifestation publiée.</Empty>}
        </Card>
        <Card title="Mon activité">
          <dl className="kv">
            <dt>Soumissions</dt><dd><Link to="/submissions">{data.submissions}</Link></dd>
            <dt>Inscriptions</dt><dd><Link to="/registrations">{data.registrations}</Link></dd>
            {data.reviews.total > 0 && <><dt>Évaluations</dt><dd><Link to="/reviews">{data.reviews.total - data.reviews.pending}/{data.reviews.total} remises</Link></dd></>}
            {user!.enrollment_year && <><dt>Matricule</dt><dd className="mono">{user!.login}</dd><dt>Promotion</dt><dd>{user!.enrollment_year} · {user!.level}</dd></>}
          </dl>
        </Card>
      </div>
    </>
  );
}
