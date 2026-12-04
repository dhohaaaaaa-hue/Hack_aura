import { Link } from 'react-router-dom';
import { useApi, useTitle } from '../lib/hooks';
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui';
import { date, RECOMMENDATION } from '../lib/format';

export default function Reviews() {
  useTitle('Mes évaluations');
  const { data, error, loading } = useApi<{ reviews: any[] }>('/reviews/mine');
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const pending = data.reviews.filter((r) => !r.submitted_at);
  const done = data.reviews.filter((r) => r.submitted_at);
  const today = new Date().toISOString().slice(0, 10);
  const Row = ({ r }: { r: any }) => (
    <tr>
      <td className="mono small nowrap">{r.number}</td>
      <td><Link to={`/reviews/${r.id}`}><strong>{r.title}</strong></Link><div className="muted small">{r.event_title}{r.theme ? ` · ${r.theme}` : ''}</div></td>
      <td className="nowrap">{r.submitted_at ? date(r.submitted_at) : <span className={r.review_deadline && r.review_deadline < today ? 'text-err' : ''}>{date(r.review_deadline)}</span>}</td>
      <td>{r.submitted_at ? <>{r.overall} / 20 <span className="muted small">· {RECOMMENDATION[r.recommendation]}</span></> : <span className="status status-warn">À évaluer</span>}</td>
    </tr>
  );
  return (
    <>
      <PageHeader title="Mes évaluations">Évaluation en double aveugle : les noms et affiliations des auteurs ne vous sont jamais communiqués, et les auteurs ne connaissent pas votre identité.</PageHeader>
      {data.reviews.length === 0 ? <Empty>Aucune soumission ne vous est assignée pour le moment. L’assignation est faite automatiquement à la clôture de l’appel.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>N°</th><th>Soumission</th><th>Échéance</th><th>État</th></tr></thead>
            <tbody>{pending.map((r) => <Row key={r.id} r={r} />)}{done.map((r) => <Row key={r.id} r={r} />)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
