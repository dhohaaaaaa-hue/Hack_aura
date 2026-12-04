import { useState } from 'react';
import { useApi, useTitle } from '../lib/hooks';
import { Empty, ErrorBox, Loading, PageHeader } from '../components/ui';

export default function Directory() {
  useTitle('Annuaire');
  const [tab, setTab] = useState<'students' | 'staff'>('students');
  return (
    <>
      <PageHeader title="Annuaire">Base des étudiants (identifiant : matricule = année d’inscription + 8 chiffres) et des personnels (identifiant : adresse e-mail).</PageHeader>
      <nav className="tabs">
        <button className={tab === 'students' ? 'active' : ''} onClick={() => setTab('students')}>Étudiants</button>
        <button className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>Enseignants et personnels</button>
      </nav>
      {tab === 'students' ? <Students /> : <Staff />}
    </>
  );
}

function Students() {
  const [q, setQ] = useState('');
  const [year, setYear] = useState('');
  const [level, setLevel] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ q, page: String(page), ...(year ? { year } : {}), ...(level ? { level } : {}) });
  const { data, error, loading } = useApi<any>(`/directory/students?${params}`, []);
  return (
    <>
      <div className="toolbar">
        <input className="search" type="search" placeholder="Nom, matricule ou e-mail…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Rechercher un étudiant" />
        <select value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }} aria-label="Promotion">
          <option value="">Toutes promotions</option>
          {data?.years?.map((y: any) => <option key={y.year} value={y.year}>{y.year} ({y.n})</option>)}
        </select>
        <select value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }} aria-label="Niveau">
          <option value="">Tous niveaux</option>
          {['L1', 'L2', 'L3', 'M1', 'M2', 'Doctorat'].map((l) => <option key={l}>{l}</option>)}
        </select>
        {data && <span className="muted small">{data.total} étudiant(s)</span>}
      </div>
      {error ? <ErrorBox error={error} /> : !data && loading ? <Loading /> : data.students.length === 0 ? <Empty>Aucun résultat.</Empty> : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Matricule</th><th>Nom</th><th>E-mail</th><th>Promotion</th><th>Niveau</th><th>Département</th></tr></thead>
              <tbody>
                {data.students.map((s: any) => (
                  <tr key={s.id}>
                    <td className="mono"><span className="mat-year">{s.matricule.slice(0, 4)}</span>{s.matricule.slice(4)}</td>
                    <td><strong>{s.last_name.toUpperCase()}</strong> {s.first_name}</td>
                    <td className="small">{s.email}</td><td>{s.enrollment_year}</td><td>{s.level}</td><td className="small">{s.department}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button>
            <span className="small">Page {data.page} / {data.pages}</span>
            <button className="btn btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Suivant</button>
          </div>
        </>
      )}
    </>
  );
}

function Staff() {
  const [q, setQ] = useState('');
  const { data, error, loading } = useApi<any>(`/directory/staff?q=${encodeURIComponent(q)}`, []);
  return (
    <>
      <div className="toolbar">
        <input className="search" type="search" placeholder="Nom ou e-mail…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un personnel" />
        {data && <span className="muted small">{data.staff.length} résultat(s)</span>}
      </div>
      {error ? <ErrorBox error={error} /> : !data && loading ? <Loading /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nom</th><th>Identifiant (e-mail)</th><th>Profil</th><th>Structure</th></tr></thead>
            <tbody>
              {data.staff.map((s: any) => (
                <tr key={s.id}>
                  <td>{s.title ? `${s.title} ` : ''}<strong>{s.last_name.toUpperCase()}</strong> {s.first_name}</td>
                  <td className="mono small">{s.email}</td><td>{s.role_label}</td><td className="small">{s.unit ?? s.institution}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
