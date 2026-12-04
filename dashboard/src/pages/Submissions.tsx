import { Link } from 'react-router-dom';
import { useApi, useTitle } from '../lib/hooks';
import { Empty, ErrorBox, Loading, PageHeader, Status } from '../components/ui';
import { date } from '../lib/format';

export default function Submissions() {
  useTitle('Mes soumissions');
  const { data, error, loading } = useApi<{ submissions: any[] }>('/submissions/mine');
  const open = useApi<any>('/overview');
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  return (
    <>
      <PageHeader title="Mes soumissions" />
      {open.data?.upcoming?.length > 0 && (
        <div className="callout">
          <strong>Appels ouverts :</strong>{' '}
          {open.data.upcoming.map((e: any, i: number) => <span key={e.id}>{i > 0 && ' · '}<Link to={`/submit/${e.id}`}>{e.title}</Link></span>)}
        </div>
      )}
      {data.submissions.length === 0 ? <Empty>Vous n’avez encore soumis aucune communication.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>N°</th><th>Titre</th><th>Manifestation</th><th>Déposée le</th><th>Statut</th></tr></thead>
            <tbody>
              {data.submissions.map((s) => (
                <tr key={s.id}>
                  <td className="mono small nowrap">{s.number}</td>
                  <td><Link to={`/submissions/${s.id}`}><strong>{s.title}</strong></Link>{s.version > 1 && <span className="muted small"> · v{s.version}</span>}</td>
                  <td className="small">{s.event_title}</td>
                  <td className="nowrap">{date(s.created_at)}</td>
                  <td><Status status={s.status} label={s.status_label} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
