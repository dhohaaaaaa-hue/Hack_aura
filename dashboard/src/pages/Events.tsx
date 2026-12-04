import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, isOrganizer } from '../lib/auth';
import { useApi, useTitle } from '../lib/hooks';
import { Empty, ErrorBox, Loading, PageHeader, Status } from '../components/ui';
import { date, EVENT_TYPES } from '../lib/format';

const FILTERS: [string, string][] = [['all', 'Toutes'], ['todo', 'À traiter'], ['draft', 'Brouillons'], ['validation', 'En validation'], ['published', 'Publiées'], ['done', 'Terminées']];

export default function Events() {
  useTitle('Manifestations');
  const { user } = useAuth();
  const { data, error, loading } = useApi<{ events: any[] }>('/events');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const events = useMemo(() => (data?.events ?? []).filter((e) => {
    if (q && !e.title.toLowerCase().includes(q.toLowerCase())) return false;
    switch (filter) {
      case 'todo': return e.my.validate_n2 || e.my.validate_n3 || (e.my.manage && ['draft', 'returned'].includes(e.status));
      case 'draft': return ['draft', 'returned'].includes(e.status);
      case 'validation': return ['submitted', 'n2_approved'].includes(e.status);
      case 'published': return e.status === 'published';
      case 'done': return ['closed', 'archived'].includes(e.status);
      default: return true;
    }
  }), [data, filter, q]);

  return (
    <>
      <PageHeader title="Manifestations" actions={isOrganizer(user) && <Link className="btn btn-primary" to="/events/new">Proposer une manifestation</Link>}>
        {user!.role === 'dept' ? 'Consultation des manifestations de votre département.' : user!.role === 'ats' ? 'Consultation (lecture seule) et appui logistique.' : null}
      </PageHeader>
      <div className="toolbar">
        <div className="segmented" role="tablist" aria-label="Filtrer">
          {FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <input className="search" type="search" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une manifestation" />
      </div>
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : events.length === 0 ? <Empty>Aucune manifestation dans cette vue.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Manifestation</th><th>Dates</th><th>Organisateur</th><th>Statut</th><th>Mon rôle</th></tr></thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td><Link to={`/events/${e.id}`}><strong>{e.title}</strong></Link><div className="muted small">{EVENT_TYPES[e.type] ?? '—'}{e.unit ? ` · ${e.unit}` : ''}</div></td>
                  <td className="nowrap">{date(e.start_date)}</td>
                  <td>{e.organizer}</td>
                  <td><Status status={e.status} label={e.status_label} />{(e.my.validate_n2 || e.my.validate_n3) && <span className="status status-warn">Action requise</span>}</td>
                  <td className="small">{[e.my.manage && 'Organisation', e.my.committee_role === 'president' && 'Président du comité', e.my.committee_role === 'reviewer' && 'Évaluateur',
                    e.my.validate_n2 && 'Avis N2', e.my.validate_n3 && 'Validation N3'].filter(Boolean).join(', ') || 'Consultation'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
