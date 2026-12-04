import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi, useTitle } from '../lib/hooks';
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui';
import { dateTime } from '../lib/format';

export default function Notifications() {
  useTitle('Notifications');
  const { data, error, loading, reload } = useApi<any>('/notifications');
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const markAll = async () => { await api.post('/notifications/read'); reload(); };
  const open = (n: any) => { if (!n.read_at) api.post('/notifications/read', { ids: [n.id] }); };
  return (
    <>
      <PageHeader title="Notifications" actions={data.unread > 0 && <button className="btn btn-sm" onClick={markAll}>Tout marquer comme lu</button>}>
        Les mêmes messages sont envoyés par e-mail (serveur SMTP de test).
      </PageHeader>
      {data.notifications.length === 0 ? <Empty>Aucune notification.</Empty> : (
        <ul className="notif-list">
          {data.notifications.map((n: any) => {
            const internal = n.link?.startsWith('/dashboard');
            const inner = <><div className="notif-head"><strong>{n.subject}</strong><time>{dateTime(n.created_at)}</time></div><p className="pre">{n.body}</p></>;
            return (
              <li key={n.id} className={n.read_at ? '' : 'unread'}>
                {n.link ? (internal ? <Link to={n.link.replace('/dashboard', '') || '/'} onClick={() => open(n)}>{inner}</Link> : <a href={n.link} onClick={() => open(n)}>{inner}</a>) : <div onClick={() => open(n)}>{inner}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
