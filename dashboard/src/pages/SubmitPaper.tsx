import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTitle } from '../lib/hooks';
import { BackLink, Card, ErrorBox, Field, Input, Loading, PageHeader, Select, Textarea } from '../components/ui';
import { date } from '../lib/format';

type Author = { full_name: string; email: string; affiliation: string };

export default function SubmitPaper() {
  useTitle('Soumettre une communication');
  const { eventId } = useParams();
  const { user } = useAuth();
  const { data: ev, error: evError } = useApi<any>(`/public/events/${eventId}`);
  const { data: inst } = useApi<any>('/institutions');
  const [f, setF] = useState({ title: '', abstract: '', keywords: '', theme_id: '' });
  const [authors, setAuthors] = useState<Author[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user && authors.length === 0) setAuthors([{ full_name: `${user.first_name} ${user.last_name}`, email: user.email, affiliation: user.institution ?? '' }]);
  }, [user, authors.length]);

  const words = f.abstract.trim() ? f.abstract.trim().split(/\s+/).length : 0;
  const kw = f.keywords.split(/[,;]/).filter((k) => k.trim()).length;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setErrors({});
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.set(k, v));
    fd.set('authors', JSON.stringify(authors));
    if (file) fd.set('file', file);
    setBusy(true);
    try { setDone(await api.post(`/events/${eventId}/submissions`, fd)); window.scrollTo(0, 0); }
    catch (err) { const x = err as ApiError; setErrors(x.fields); setError(x.message); }
    finally { setBusy(false); }
  }

  if (evError) return <ErrorBox error={evError} />;
  if (!ev) return <Loading />;
  const event = ev.event;
  if (done) {
    return (
      <>
        <PageHeader title="Soumission enregistrée" kicker={event.title} />
        <Card>
          <p className="big-number">{done.submission.number}</p>
          <p>Votre communication a bien été reçue. Un accusé de réception vous a été adressé par e-mail et reste disponible ci-dessous.</p>
          <div className="row-actions">
            <a className="btn" href={done.ack} target="_blank" rel="noopener">Accusé de réception (PDF)</a>
            <Link className="btn btn-primary" to={`/submissions/${done.submission.id}`}>Suivre ma soumission</Link>
          </div>
        </Card>
      </>
    );
  }
  const closed = event.cfp_state !== 'open';
  return (
    <>
      <BackLink to="/submissions">Mes soumissions</BackLink>
      <PageHeader title="Soumettre une communication" kicker={event.title}>
        Date limite : <strong>{date(event.cfp_deadline)}</strong>. {event.submission_format}
      </PageHeader>
      {closed && <div className="alert alert-err">L’appel à communications est clos : les soumissions ne sont plus acceptées.</div>}
      <form className="form form-narrow" onSubmit={submit} noValidate>
        {error && <div className="alert alert-err" role="alert">{error}</div>}
        <Field id="p-theme" label="Thème" required error={errors.theme_id}>
          <Select id="p-theme" value={f.theme_id} onChange={(e) => setF({ ...f, theme_id: e.target.value })} invalid={!!errors.theme_id}>
            <option value="">— Choisir —</option>
            {ev.themes.map((t: any) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>
        </Field>
        <Field id="p-title" label="Titre" required error={errors.title}><Input id="p-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} invalid={!!errors.title} /></Field>
        <Field id="p-abstract" label="Résumé" required error={errors.abstract} hint={`${words} mot(s) — 30 minimum.`}>
          <Textarea id="p-abstract" rows={7} value={f.abstract} onChange={(e) => setF({ ...f, abstract: e.target.value })} invalid={!!errors.abstract} />
        </Field>
        <Field id="p-kw" label="Mots-clés" required error={errors.keywords} hint={`Séparés par des virgules — ${kw} saisi(s), 2 minimum.`}>
          <Input id="p-kw" value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} invalid={!!errors.keywords} />
        </Field>

        <fieldset className={`field${errors.authors ? ' has-error' : ''}`}>
          <legend>Auteurs et affiliations</legend>
          <p className="hint">L’ordre est celui de la publication. Les affiliations servent à écarter les évaluateurs en conflit d’intérêt ; elles ne sont jamais montrées aux évaluateurs.</p>
          <datalist id="institutions">{inst?.institutions.map((i: any) => <option key={i.id} value={i.name} />)}</datalist>
          {authors.map((a, i) => (
            <div className="author-row" key={i}>
              <span className="theme-n">{i + 1}</span>
              <input aria-label={`Auteur ${i + 1} — nom complet`} placeholder="Nom complet" value={a.full_name} onChange={(e) => setAuthors(authors.map((x, j) => (j === i ? { ...x, full_name: e.target.value } : x)))} />
              <input aria-label={`Auteur ${i + 1} — e-mail`} placeholder="E-mail" type="email" value={a.email} onChange={(e) => setAuthors(authors.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
              <input aria-label={`Auteur ${i + 1} — affiliation`} placeholder="Établissement" list="institutions" value={a.affiliation} onChange={(e) => setAuthors(authors.map((x, j) => (j === i ? { ...x, affiliation: e.target.value } : x)))} />
              <button type="button" className="btn btn-ghost btn-sm" disabled={authors.length === 1} onClick={() => setAuthors(authors.filter((_, j) => j !== i))}>Retirer</button>
            </div>
          ))}
          <button type="button" className="btn btn-sm" onClick={() => setAuthors([...authors, { full_name: '', email: '', affiliation: '' }])}>Ajouter un co-auteur</button>
          {errors.authors && <p className="error">{errors.authors}</p>}
        </fieldset>

        <Field id="p-file" label="Article complet (PDF anonymisé)" required error={errors.file} hint="PDF, 10 Mo maximum. Retirez noms et affiliations du document.">
          <input id="p-file" type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        <button className="btn btn-primary" disabled={busy || closed}>{busy ? 'Envoi…' : 'Soumettre'}</button>
      </form>
    </>
  );
}
