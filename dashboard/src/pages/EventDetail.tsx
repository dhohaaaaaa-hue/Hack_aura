import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useApi, useTitle } from '../lib/hooks';
import { AuditLog, BackLink, Card, Empty, ErrorBox, Field, Input, Loading, PageHeader, Select, Stat, Status, Textarea, Timeline, useToast } from '../components/ui';
import { CATEGORY, date, dateTime, EVENT_TYPES, money } from '../lib/format';

export default function EventDetail() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi<any>(`/events/${id}`);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  useTitle(data?.event?.title ?? 'Manifestation');
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const ev = data.event;
  const my = ev.my;
  const published = ['published', 'closed', 'archived'].includes(ev.status);
  const tabs: [string, string, boolean][] = [
    ['overview', 'Synthèse', true],
    ['committee', `Comité (${data.committee.length})`, true],
    ['registrations', `Inscriptions (${data.stats.registered})`, published && my.view],
    ['program', 'Programme', published && my.manage],
    ['closing', 'Clôture et actes', published && my.manage],
  ];

  return (
    <>
      <BackLink to="/events">Manifestations</BackLink>
      <PageHeader title={ev.title} kicker={`${EVENT_TYPES[ev.type] ?? 'Manifestation'}${ev.unit ? ` · ${ev.unit}` : ''}`}
        actions={<>
          {my.manage && ['draft', 'returned'].includes(ev.status) && <Link className="btn btn-primary" to={`/events/${ev.id}/edit`}>{ev.status === 'returned' ? 'Corriger et resoumettre' : 'Compléter le brouillon'}</Link>}
          {my.chair && ev.status === 'published' && <Link className="btn btn-primary" to={`/events/${ev.id}/evaluation`}>Tableau du président</Link>}
          {published && <a className="btn" href={`/e/${ev.slug}`} target="_blank" rel="noopener">Page publique ↗</a>}
        </>}>
        <Status status={ev.status} label={ev.status_label} /> <span className="muted">{date(ev.start_date)}{ev.end_date && ev.end_date !== ev.start_date ? ` – ${date(ev.end_date)}` : ''} · {ev.venue ?? 'Lieu à préciser'} · {ev.organizer}</span>
      </PageHeader>

      <nav className="tabs" aria-label="Sections">
        {tabs.filter((t) => t[2]).map(([k, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setParams({ tab: k })}>{l}</button>
        ))}
      </nav>

      {tab === 'overview' && <OverviewTab data={data} reload={reload} />}
      {tab === 'committee' && <CommitteeTab data={data} reload={reload} />}
      {tab === 'registrations' && <RegistrationsTab ev={ev} />}
      {tab === 'program' && <ProgramTab ev={ev} />}
      {tab === 'closing' && <ClosingTab data={data} reload={reload} />}
    </>
  );
}

function OverviewTab({ data, reload }: { data: any; reload: () => void }) {
  const ev = data.event;
  const s = data.stats;
  return (
    <div className="detail-grid">
      <div className="stack-lg">
        {(ev.my.validate_n2 || ev.my.validate_n3) && <ValidationForm ev={ev} level={ev.my.validate_n2 ? 'N2' : 'N3'} onDone={reload} />}
        {ev.status === 'published' && (
          <div className="stats-row">
            <Stat label="Soumissions" value={s.submissions} hint={`${s.accepted} acceptée(s)`} />
            <Stat label="Évaluations" value={`${s.reviewsDone}/${s.reviewsAssigned}`} hint={ev.assignment_done ? 'assignées' : 'assignation à la clôture'} />
            <Stat label="Inscrits" value={s.registered} hint={`${s.paid} payé(s)`} />
            <Stat label="Recettes" value={money(s.revenue)} />
          </div>
        )}
        <Card title="Dossier de la manifestation">
          <dl className="kv">
            <dt>Type</dt><dd>{EVENT_TYPES[ev.type] ?? '—'}</dd>
            <dt>Organisateur</dt><dd>{ev.organizer}{ev.unit ? ` — ${ev.unit}` : ''}</dd>
            <dt>Dates</dt><dd>{date(ev.start_date)} – {date(ev.end_date)}</dd>
            <dt>Lieu</dt><dd>{ev.venue ?? '—'}{ev.room_code ? ` (${ev.room_code})` : ''}</dd>
            <dt>Objectifs</dt><dd className="pre">{ev.objectives ?? '—'}</dd>
            <dt>Thèmes</dt><dd>{data.themes.length ? <ol className="plain-ol">{data.themes.map((t: any) => <li key={t.id}>{t.label}</li>)}</ol> : '—'}</dd>
            <dt>Appel</dt><dd>du {date(ev.cfp_open)} au {date(ev.cfp_deadline)} · évaluation jusqu’au {date(ev.review_deadline)} · {ev.reviewers_per_submission} évaluateur(s) par soumission</dd>
            <dt>Tarifs</dt><dd>Présentateur {money(ev.fee_presenter)} · Auditeur {money(ev.fee_listener)} · Étudiant {money(ev.fee_student)}</dd>
            {ev.housing_quota > 0 && <><dt>Hébergement</dt><dd>{s.housing}/{ev.housing_quota} places réservées</dd></>}
            <dt>Budget prévisionnel</dt><dd>{money(ev.budget_requested)}</dd>
            {ev.resources_allocated && <><dt>Ressources (N2)</dt><dd>{ev.resources_allocated}</dd></>}
            {ev.budget_code && <><dt>Budget alloué (N3)</dt><dd>{money(ev.budget_allocated)} · code <span className="mono">{ev.budget_code}</span></dd></>}
          </dl>
          {data.room_conflicts?.length > 0 && <p className="alert alert-warn small">Salle {ev.room_code} déjà réservée : {data.room_conflicts.map((c: any) => c.label).join(', ')}</p>}
        </Card>
        {data.validations.length > 0 && (
          <Card title="Avis et validations">
            <ul className="validations">
              {data.validations.map((v: any) => (
                <li key={v.id} className={v.decision}>
                  <div><strong>{v.level === 'N2' ? 'Faculté (N2)' : 'Rectorat (N3)'}</strong> — {v.decision === 'approved' ? 'Favorable' : 'Refus / renvoi'}<span className="muted"> · {v.author} · {dateTime(v.created_at)}</span></div>
                  <p>{v.opinion}</p>
                  {v.resources && <p className="small muted">Ressources : {v.resources}</p>}
                  {v.budget_code && <p className="small muted">Budget alloué : {money(v.budget_allocated)} · code {v.budget_code}</p>}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <div className="stack-lg">
        <Card title="Circuit de validation (W1)"><Timeline steps={data.timeline} /></Card>
        <Card title="Journal horodaté"><AuditLog log={data.log} /></Card>
      </div>
    </div>
  );
}

function ValidationForm({ ev, level, onDone }: { ev: any; level: 'N2' | 'N3'; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ decision: '', opinion: '', resources: '', budget_allocated: String(ev.budget_requested ?? ''), budget_code: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/events/${ev.id}/validations`, { ...f, budget_allocated: f.budget_allocated === '' ? null : Number(f.budget_allocated) });
      toast(f.decision === 'rejected' ? 'Dossier renvoyé à l’organisateur avec le motif' : level === 'N2' ? 'Avis favorable transmis au rectorat' : 'Manifestation validée : la page publique est en ligne');
      onDone();
    } catch (err) {
      setErrors((err as ApiError).fields);
      toast((err as ApiError).message, 'err');
    } finally { setBusy(false); }
  }
  return (
    <Card title={level === 'N2' ? 'Avis motivé de la faculté (N2)' : 'Validation budgétaire du rectorat (N3)'} className="card-attention">
      <form onSubmit={submit} className="form" noValidate>
        <fieldset className={`field${errors.decision ? ' has-error' : ''}`}>
          <legend>Décision</legend>
          <div className="radio-row">
            <label className="choice"><input type="radio" name="decision" value="approved" checked={f.decision === 'approved'} onChange={() => setF({ ...f, decision: 'approved' })} /> {level === 'N2' ? 'Avis favorable' : 'Valider et publier'}</label>
            <label className="choice"><input type="radio" name="decision" value="rejected" checked={f.decision === 'rejected'} onChange={() => setF({ ...f, decision: 'rejected' })} /> Renvoyer à l’organisateur</label>
          </div>
          {errors.decision && <p className="error">{errors.decision}</p>}
        </fieldset>
        <Field id="v-opinion" label={f.decision === 'rejected' ? 'Motif du renvoi' : 'Avis motivé'} required error={errors.opinion}
          hint={level === 'N2' ? 'Intérêt scientifique et ressources mobilisables.' : 'Observations sur le budget.'}>
          <Textarea id="v-opinion" rows={3} value={f.opinion} onChange={(e) => setF({ ...f, opinion: e.target.value })} invalid={!!errors.opinion} />
        </Field>
        {level === 'N2' && f.decision !== 'rejected' && (
          <Field id="v-res" label="Ressources allouées"><Input id="v-res" value={f.resources} onChange={(e) => setF({ ...f, resources: e.target.value })} placeholder="Salles, logistique, personnel…" /></Field>
        )}
        {level === 'N3' && f.decision !== 'rejected' && (
          <div className="grid-2">
            <Field id="v-budget" label="Budget alloué (DA)" required error={errors.budget_allocated} hint={`Demandé : ${money(ev.budget_requested)}`}>
              <Input id="v-budget" type="number" min={0} value={f.budget_allocated} onChange={(e) => setF({ ...f, budget_allocated: e.target.value })} invalid={!!errors.budget_allocated} />
            </Field>
            <Field id="v-code" label="Code budgétaire" required error={errors.budget_code} hint="Ex. 21-13-04">
              <Input id="v-code" className="mono" value={f.budget_code} onChange={(e) => setF({ ...f, budget_code: e.target.value.toUpperCase() })} invalid={!!errors.budget_code} />
            </Field>
          </div>
        )}
        <button className="btn btn-primary" disabled={busy || !f.decision}>Enregistrer la décision</button>
      </form>
    </Card>
  );
}

function CommitteeTab({ data, reload }: { data: any; reload: () => void }) {
  const ev = data.event;
  const toast = useToast();
  const [mode, setMode] = useState<'internal' | 'external'>('internal');
  const [f, setF] = useState({ login: '', role: 'reviewer', first_name: '', last_name: '', email: '', institution: '', title: '' });
  const [invite, setInvite] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const { data: staff } = useApi<any>(ev.my.manage && q.length >= 2 ? `/directory/staff?q=${encodeURIComponent(q)}` : null, [q]);
  const hasPresident = data.committee.some((m: any) => m.role === 'president');

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post(`/events/${ev.id}/committee`, { ...f, mode });
      setInvite(res.invite_link);
      toast(mode === 'external' ? 'Invitation envoyée au membre externe' : 'Membre ajouté et notifié');
      setF({ login: '', role: 'reviewer', first_name: '', last_name: '', email: '', institution: '', title: '' }); setQ('');
      reload();
    } catch (err) { toast((err as ApiError).message, 'err'); }
  }
  async function remove(memberId: number) {
    try { await api.del(`/events/${ev.id}/committee/${memberId}`); reload(); } catch (err) { toast((err as ApiError).message, 'err'); }
  }
  const inst = new Set(data.committee.map((m: any) => m.institution));

  return (
    <div className="detail-grid">
      <Card title="Comité scientifique" actions={<span className="muted small">{data.committee.length} membre(s) · {data.committee.filter((m: any) => m.external).length} externe(s) · {inst.size} établissement(s)</span>}>
        {data.committee.length === 0 ? <Empty>Aucun membre pour l’instant.</Empty> : (
          <table className="table">
            <thead><tr><th>Membre</th><th>Établissement</th><th>Rôle</th><th>Statut</th>{ev.my.manage && <th />}</tr></thead>
            <tbody>
              {data.committee.map((m: any) => (
                <tr key={m.id}>
                  <td><strong>{m.title ? `${m.title} ` : ''}{m.first_name} {m.last_name}</strong><div className="muted small mono">{m.email}</div></td>
                  <td>{m.institution}{m.external ? <span className="status status-info">Externe</span> : null}</td>
                  <td>{m.role === 'president' ? 'Président' : 'Évaluateur'}</td>
                  <td className="small">{m.accepted_at ? 'Actif' : <span className="text-warn">Invitation envoyée</span>}</td>
                  {ev.my.manage && <td className="num"><button className="btn btn-ghost btn-sm" onClick={() => remove(m.id)}>Retirer</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {ev.my.manage && (
        <Card title="Ajouter un membre">
          <div className="segmented" role="tablist">
            <button role="tab" aria-selected={mode === 'internal'} className={mode === 'internal' ? 'active' : ''} onClick={() => setMode('internal')}>Enseignant de l’université</button>
            <button role="tab" aria-selected={mode === 'external'} className={mode === 'external' ? 'active' : ''} onClick={() => setMode('external')}>Membre externe</button>
          </div>
          <form onSubmit={add} className="form">
            {mode === 'internal' ? (
              <Field id="c-q" label="Rechercher par nom ou e-mail">
                <Input id="c-q" value={q} onChange={(e) => { setQ(e.target.value); setF({ ...f, login: e.target.value }); }} placeholder="ex. y.mansouri@univ-demo.dz" autoComplete="off" />
                {staff?.staff?.length > 0 && q !== f.login + ' ' && (
                  <ul className="suggest">
                    {staff.staff.filter((s: any) => !['student', 'ats'].includes(s.role)).slice(0, 6).map((s: any) => (
                      <li key={s.id}><button type="button" onClick={() => { setF({ ...f, login: s.email }); setQ(s.email); }}>
                        <span>{s.title} {s.first_name} {s.last_name}</span><span className="muted small">{s.email} · {s.institution}</span></button></li>
                    ))}
                  </ul>
                )}
              </Field>
            ) : (
              <>
                <div className="grid-2">
                  <Field id="c-fn" label="Prénom" required><Input id="c-fn" value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
                  <Field id="c-ln" label="Nom" required><Input id="c-ln" value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
                </div>
                <Field id="c-em" label="Adresse e-mail" required hint="Servira d’identifiant de connexion."><Input id="c-em" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
                <Field id="c-in" label="Établissement" required><Input id="c-in" value={f.institution} onChange={(e) => setF({ ...f, institution: e.target.value })} /></Field>
              </>
            )}
            <Field id="c-role" label="Rôle">
              <Select id="c-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
                <option value="reviewer">Évaluateur</option>
                <option value="president" disabled={hasPresident}>Président{hasPresident ? ' (déjà désigné)' : ''}</option>
              </Select>
            </Field>
            <button className="btn btn-primary">{mode === 'external' ? 'Envoyer l’invitation' : 'Ajouter au comité'}</button>
          </form>
          {invite && <p className="alert alert-ok small">Invitation envoyée. Lien d’activation (également transmis par e-mail) : <a href={`${invite}`}>{window.location.origin}{invite}</a></p>}
        </Card>
      )}
    </div>
  );
}

function RegistrationsTab({ ev }: { ev: any }) {
  const { data, loading, error } = useApi<any>(`/events/${ev.id}/registrations`);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const s = data.stats;
  const rows = data.registrations.filter((r: any) =>
    (filter === 'all' || (filter === 'paid' && r.payment_status === 'paid') || (filter === 'pending' && r.payment_status !== 'paid') || (filter === 'present' && r.present) || filter === r.category)
    && (!q || `${r.first_name} ${r.last_name} ${r.email} ${r.reference}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <div className="stats-row">
        <Stat label="Inscrits" value={s.registered} hint={`Présentateurs ${s.byCategory.presenter} · Auditeurs ${s.byCategory.listener} · Étudiants ${s.byCategory.student}`} />
        <Stat label="Paiements confirmés" value={s.paid} hint={`${s.pending} en attente`} />
        <Stat label="Présents / payés" value={`${s.present} / ${s.paid}`} hint={`${s.presenceRate} % de présence`} />
        <Stat label="Recettes" value={money(s.revenue)} />
      </div>
      <div className="toolbar">
        <div className="segmented">
          {[['all', 'Tous'], ['paid', 'Payés'], ['pending', 'En attente'], ['present', 'Présents'], ['presenter', 'Présentateurs'], ['listener', 'Auditeurs'], ['student', 'Étudiants']].map(([k, l]) =>
            <button key={k} className={filter === k ? 'active' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <input className="search" type="search" placeholder="Nom, e-mail, référence…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un inscrit" />
        <a className="btn btn-sm" href={`/api/events/${ev.id}/registrations.csv`}>Exporter (CSV)</a>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Participant</th><th>Catégorie</th><th className="num">Tarif</th><th>Paiement</th><th>Présence</th><th>Référence</th></tr></thead>
          <tbody>
            {rows.map((r: any) => (
              <tr key={r.id}>
                <td><strong>{r.last_name.toUpperCase()} {r.first_name}</strong><div className="muted small">{r.email}{r.affiliation ? ` · ${r.affiliation}` : ''}</div></td>
                <td>{CATEGORY[r.category]}{r.housing ? <div className="muted small">Hébergement {r.housing_nights} nuit(s)</div> : null}</td>
                <td className="num">{money(r.fee)}</td>
                <td>{r.payment_status === 'paid' ? <Status status="paid" label="Payé" /> : <Status status="pending" label="En attente" />}{r.transaction_ref && <div className="muted small mono">{r.transaction_ref}</div>}</td>
                <td>{r.present ? <span className="text-ok">Pointé · {dateTime(r.checked_in_at)}</span> : <span className="muted">—</span>}</td>
                <td className="mono small"><a href={`/e/${ev.slug}/inscription/${r.reference}`} target="_blank" rel="noopener">{r.reference}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Empty>Aucun inscrit dans cette vue.</Empty>}
      </div>
    </>
  );
}

function ProgramTab({ ev }: { ev: any }) {
  const toast = useToast();
  const { data, loading, setData } = useApi<any>(`/events/${ev.id}/program`);
  if (loading || !data) return <Loading />;
  async function auto() {
    try { setData(await api.post(`/events/${ev.id}/program/auto`)); toast('Programme généré et publié sur la page publique'); } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  async function update(p: any, k: string, v: string) {
    try { setData(await api.put(`/events/${ev.id}/program/${p.id}`, { session_label: p.session_label, slot: p.slot, [k]: v })); } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  return (
    <Card title="Programme détaillé" actions={<button className="btn btn-sm" onClick={auto}>Générer à partir des communications acceptées</button>}>
      <p className="muted small">Les communications acceptées sont regroupées par thème en sessions de 20 minutes. Toute modification est reportée sur la page publique.</p>
      {data.program.length === 0 ? <Empty>Aucune communication acceptée pour le moment.</Empty> : (
        <table className="table">
          <thead><tr><th>Horaire</th><th>Session</th><th>Communication</th></tr></thead>
          <tbody>
            {data.program.map((p: any) => (
              <tr key={p.id}>
                <td><input className="cell-input mono" aria-label={`Horaire ${p.number}`} defaultValue={p.slot ?? ''} onBlur={(e) => e.target.value !== (p.slot ?? '') && update(p, 'slot', e.target.value)} placeholder="09:30–09:50" /></td>
                <td><input className="cell-input" aria-label={`Session ${p.number}`} defaultValue={p.session_label ?? ''} onBlur={(e) => e.target.value !== (p.session_label ?? '') && update(p, 'session_label', e.target.value)} /></td>
                <td><strong>{p.title}</strong><div className="muted small">{p.number} · {p.authors}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function ClosingTab({ data, reload }: { data: any; reload: () => void }) {
  const ev = data.event;
  const toast = useToast();
  const [result, setResult] = useState<any>(null);
  async function close() {
    if (!confirm('Clôturer la manifestation ? Les attestations seront délivrées aux participants pointés présents.')) return;
    try { const r = await api.post(`/events/${ev.id}/close`); toast(`${r.certificates} attestation(s) délivrée(s)`); reload(); } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  async function proceedings() {
    try { setResult(await api.post(`/events/${ev.id}/proceedings`)); toast('Actes générés, archivés dans BIB et transmis à ASJP'); reload(); } catch (e) { toast((e as ApiError).message, 'err'); }
  }
  const s = data.stats;
  return (
    <div className="detail-grid">
      <Card title="Clôture de la manifestation">
        {ev.status === 'published' ? (
          <>
            <p>À l’issue de la manifestation, la clôture délivre l’attestation de participation (PDF avec QR Code) aux <strong>{s.present}</strong> participant(s) pointé(s) présent(s).</p>
            <button className="btn btn-primary" onClick={close}>Clôturer et délivrer les attestations</button>
          </>
        ) : <p>Manifestation terminée le {dateTime(ev.ended_at)} — {s.present} attestation(s) délivrée(s).</p>}
      </Card>
      <Card title="Actes et rapport final">
        <p className="muted small">Collecte des versions finales, livre d’actes (PDF avec sommaire), archivage BIB, transmission ASJP pour indexation et rapport final envoyé à la faculté et au rectorat.</p>
        <dl className="kv">
          <dt>Communications acceptées</dt><dd>{s.accepted}</dd>
          <dt>Taux d’acceptation</dt><dd>{s.acceptanceRate} %</dd>
          <dt>Présents</dt><dd>{s.present} / {s.paid}</dd>
        </dl>
        {ev.status === 'published' ? <p className="small muted">Disponible après la clôture.</p>
          : <button className="btn btn-primary" onClick={proceedings}>{ev.status === 'archived' ? 'Régénérer les liens' : 'Générer et transmettre les actes'}</button>}
        {result && (
          <ul className="list">
            <li><a href={result.proceedings} target="_blank" rel="noopener">Livre d’actes (PDF)</a></li>
            <li><a href={result.report} target="_blank" rel="noopener">Rapport final (PDF)</a></li>
            <li>BIB : <span className="mono">{result.bib.record_id}</span><span className="muted small">{result.bib.citation}</span></li>
            <li>ASJP : DOI <span className="mono">{result.asjp.doi}</span><span className="muted small">{result.asjp.status}</span></li>
          </ul>
        )}
      </Card>
    </div>
  );
}
