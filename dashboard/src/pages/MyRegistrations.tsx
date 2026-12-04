import { useApi, useTitle } from '../lib/hooks';
import { Card, Empty, ErrorBox, Loading, PageHeader, Status, Timeline } from '../components/ui';
import { date, money } from '../lib/format';

const DOCS: Record<string, string> = { receipt: 'Reçu', badge: 'Badge', certificate: 'Attestation' };

export default function MyRegistrations() {
  useTitle('Mes inscriptions');
  const { data, error, loading } = useApi<{ registrations: any[] }>('/registrations/mine');
  const ov = useApi<any>('/overview');
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  return (
    <>
      <PageHeader title="Mes inscriptions">Reçus, badges et attestations de participation.</PageHeader>
      {data.registrations.length === 0 && <Empty>Vous n’êtes inscrit(e) à aucune manifestation.</Empty>}
      <div className="stack-lg">
        {data.registrations.map((r) => (
          <Card key={r.reference} title={r.event.title} actions={<a className="btn btn-sm" href={`/e/${r.event.slug}/inscription/${r.reference}`}>Ouvrir le suivi</a>}>
            <div className="reg-grid">
              <dl className="kv">
                <dt>Référence</dt><dd className="mono">{r.reference}</dd>
                <dt>Catégorie</dt><dd>{r.category_label} · {money(r.fee)}</dd>
                <dt>Dates</dt><dd>{date(r.event.start_date)}</dd>
                <dt>Paiement</dt><dd>{r.payment_status === 'paid' ? <Status status="paid" label="Payé" /> : <Status status="pending" label="En attente de paiement" />}</dd>
                <dt>Documents</dt><dd>{Object.keys(r.documents).length ? Object.entries(r.documents).map(([k, href]) => <a key={k} className="doc-link" href={href as string} target="_blank" rel="noopener">{DOCS[k]}</a>) : <span className="muted">—</span>}</dd>
              </dl>
              <Timeline steps={r.timeline} />
            </div>
          </Card>
        ))}
      </div>
      {ov.data?.upcoming?.length > 0 && (
        <Card title="S’inscrire à une manifestation">
          <ul className="list">{ov.data.upcoming.map((e: any) => <li key={e.id}><a href={`/e/${e.slug}/inscription`}>{e.title}</a><span className="muted">{date(e.start_date)}</span></li>)}</ul>
        </Card>
      )}
    </>
  );
}
