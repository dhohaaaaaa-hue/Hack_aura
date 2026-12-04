import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTitle } from '../lib/hooks';
import { BackLink, Field, Input, Loading, PageHeader, Select, Textarea, useToast } from '../components/ui';
import { EVENT_TYPES, dateTime } from '../lib/format';

type Theme = { id?: number; label: string; label_en?: string };
type Form = Record<string, any> & { themes: Theme[] };

const EMPTY: Form = {
  type: '', title: '', title_en: '', start_date: '', end_date: '', venue: '', room_code: '', objectives: '', description: '', description_en: '',
  budget_requested: '', cfp_open: '', cfp_deadline: '', review_deadline: '', notification_date: '', submission_format: '',
  reviewers_per_submission: 2, fee_presenter: '', fee_listener: '', fee_student: '', housing_quota: 0, themes: [{ label: '' }],
};
const FIELDS = Object.keys(EMPTY).filter((k) => k !== 'themes');
const LOCAL_KEY = 'r6:event-draft';

/** Mêmes règles que le serveur (EV-01) — affichées en temps réel */
function validate(f: Form) {
  const e: Record<string, string> = {};
  if (!f.type) e.type = 'Choisissez le type de manifestation';
  if (!f.title || f.title.trim().length < 8) e.title = 'Intitulé requis (8 caractères minimum)';
  if (!f.start_date) e.start_date = 'Date de début requise';
  if (!f.end_date) e.end_date = 'Date de fin requise';
  else if (f.start_date && f.end_date < f.start_date) e.end_date = 'La fin doit suivre le début';
  if (!f.venue || f.venue.trim().length < 3) e.venue = 'Lieu requis';
  if (!f.objectives || f.objectives.trim().length < 30) e.objectives = `Objectifs requis (encore ${Math.max(0, 30 - (f.objectives?.trim().length || 0))} caractères)`;
  if (!(Number(f.budget_requested) > 0)) e.budget_requested = 'Budget prévisionnel requis';
  if (!f.cfp_open) e.cfp_open = "Date d'ouverture requise";
  if (!f.cfp_deadline) e.cfp_deadline = 'Date limite requise';
  else {
    if (f.cfp_open && f.cfp_deadline <= f.cfp_open) e.cfp_deadline = "Doit suivre l'ouverture de l'appel";
    if (f.start_date && f.cfp_deadline > f.start_date) e.cfp_deadline = 'Doit précéder la manifestation';
  }
  if (f.review_deadline && f.cfp_deadline && f.review_deadline < f.cfp_deadline) e.review_deadline = 'Doit suivre la clôture des soumissions';
  for (const k of ['fee_presenter', 'fee_listener', 'fee_student']) if (f[k] === '' || !(Number(f[k]) >= 0)) e[k] = 'Tarif requis (0 si gratuit)';
  const n = Number(f.reviewers_per_submission);
  if (!(n >= 1 && n <= 5)) e.reviewers_per_submission = 'Entre 1 et 5';
  if (!f.themes.some((t) => t.label.trim())) e.themes = 'Ajoutez au moins un thème';
  return e;
}

function payload(f: Form) {
  const out: Record<string, any> = {};
  for (const k of FIELDS) {
    const v = f[k];
    out[k] = v === '' ? null : ['budget_requested', 'fee_presenter', 'fee_listener', 'fee_student', 'housing_quota', 'reviewers_per_submission'].includes(k) && v !== null ? Number(v) : v;
  }
  out.themes = f.themes.filter((t) => t.label.trim());
  return out;
}

export default function EventForm() {
  const { id } = useParams();
  const isNew = !id;
  useTitle(isNew ? 'Proposer une manifestation' : 'Modifier la proposition');
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState<Form | null>(isNew ? null : null);
  const [eventId, setEventId] = useState<number | null>(id ? Number(id) : null);
  const [status, setStatus] = useState<string>('draft');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<{ at?: string; saving?: boolean; error?: string }>({});
  const [returned, setReturned] = useState<string | null>(null);
  const [rooms, setRooms] = useState<any[]>([]);
  const dirty = useRef(false);
  const creating = useRef<Promise<number> | null>(null);

  // Chargement
  useEffect(() => {
    if (isNew) {
      const local = localStorage.getItem(LOCAL_KEY);
      setForm(local ? { ...EMPTY, ...JSON.parse(local) } : EMPTY);
      return;
    }
    api.get(`/events/${id}`).then((d) => {
      const ev = d.event;
      const f: Form = { ...EMPTY };
      for (const k of FIELDS) f[k] = ev[k] ?? '';
      for (const k of ['start_date', 'end_date', 'cfp_open', 'cfp_deadline', 'review_deadline', 'notification_date']) f[k] = (ev[k] || '').slice(0, 10);
      f.themes = d.themes.length ? d.themes : [{ label: '' }];
      setForm(f);
      setStatus(ev.status);
      if (ev.status === 'returned') setReturned(d.validations[d.validations.length - 1]?.opinion ?? null);
      setSaveState({ at: ev.updated_at });
    }).catch((e) => toast((e as ApiError).message, 'err'));
  }, [id, isNew, toast]);

  const errors = useMemo(() => (form ? validate(form) : {}), [form]);
  const show = (k: string) => (touched[k] || showAll) ? errors[k] || serverErrors[k] : serverErrors[k];

  // Sauvegarde automatique du brouillon (debounce)
  useEffect(() => {
    if (!form || !dirty.current) return;
    if (isNew && !eventId) localStorage.setItem(LOCAL_KEY, JSON.stringify(form));
    const t = setTimeout(() => save(false), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  async function save(manual: boolean): Promise<number | null> {
    if (!form) return null;
    if (!form.title || form.title.trim().length < 3) { if (manual) toast('Saisissez au moins un intitulé pour enregistrer le brouillon', 'err'); return null; }
    setSaveState((s) => ({ ...s, saving: true, error: undefined }));
    try {
      let currentId = eventId;
      if (!currentId) {
        creating.current ??= api.post('/events', payload(form)).then((d) => d.event.id as number);
        currentId = await creating.current;
        setEventId(currentId);
        localStorage.removeItem(LOCAL_KEY);
        window.history.replaceState(null, '', `/dashboard/events/${currentId}/edit`);
      }
      const d = await api.put(`/events/${currentId}`, payload(form));
      dirty.current = false;
      setSaveState({ at: d.event.updated_at });
      if (manual) toast('Brouillon enregistré');
      return currentId;
    } catch (e) {
      setSaveState({ error: (e as ApiError).message });
      return null;
    }
  }

  // EV-05 : disponibilité des salles (mock R13)
  useEffect(() => {
    if (!form?.start_date) return;
    const q = new URLSearchParams({ start: form.start_date, end: form.end_date || form.start_date, ...(eventId ? { event_id: String(eventId) } : {}) });
    api.get(`/events/-/rooms?${q}`).then((d) => setRooms(d.rooms)).catch(() => {});
  }, [form?.start_date, form?.end_date, eventId]);

  if (!form) return <Loading />;
  if (!['draft', 'returned'].includes(status)) {
    return <><BackLink to={`/events/${id}`}>Retour</BackLink><p className="alert">Cette proposition a été transmise : elle n’est plus modifiable depuis ce formulaire.</p></>;
  }

  const set = (k: string, v: any) => { dirty.current = true; setForm((f) => ({ ...f!, [k]: v })); setServerErrors((s) => ({ ...s, [k]: '' })); };
  const bind = (k: string) => ({
    id: `f-${k}`, value: form[k] ?? '', invalid: !!show(k),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value),
    onBlur: () => setTouched((t) => ({ ...t, [k]: true })),
  });
  const room = rooms.find((r) => r.code === form.room_code);
  const errorCount = Object.keys(errors).length;

  async function submitProposal() {
    setShowAll(true);
    if (errorCount) { toast(`Le dossier contient ${errorCount} point(s) à compléter`, 'err'); return; }
    const savedId = await save(false);
    if (!savedId) return;
    try {
      await api.post(`/events/${savedId}/submit`);
      toast('Proposition transmise à la faculté (N2). Accusé de réception envoyé.');
      nav(`/events/${savedId}`);
    } catch (e) {
      const err = e as ApiError;
      setServerErrors(err.fields);
      toast(err.message, 'err');
    }
  }

  const themeErr = (touched.themes || showAll) && errors.themes;

  return (
    <>
      <BackLink to={eventId ? `/events/${eventId}` : '/events'}>Manifestations</BackLink>
      <PageHeader title={isNew && !eventId ? 'Proposer une manifestation' : form.title || 'Proposition'} kicker={status === 'returned' ? 'Dossier renvoyé — à corriger' : 'Brouillon'}>
        Organisateur : {user!.title} {user!.first_name} {user!.last_name} · {user!.unit}
      </PageHeader>
      {returned && <div className="alert alert-warn" role="status"><strong>Motif du renvoi :</strong> {returned}</div>}

      <div className="form-layout">
        <form className="form-main" onSubmit={(e) => { e.preventDefault(); submitProposal(); }} noValidate>
          <fieldset className="form-section">
            <legend>Identification</legend>
            <Field id="f-type" label="Type de manifestation" required error={show('type')}>
              <Select {...bind('type')}>
                <option value="">— Choisir —</option>
                {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field id="f-title" label="Intitulé" required error={show('title')}><Input {...bind('title')} maxLength={200} /></Field>
            <Field id="f-title_en" label="Intitulé en anglais" hint="Recommandé pour une conférence internationale (page publique bilingue)."><Input {...bind('title_en')} /></Field>
          </fieldset>

          <fieldset className="form-section">
            <legend>Dates et lieu</legend>
            <div className="grid-2">
              <Field id="f-start_date" label="Début" required error={show('start_date')}><Input type="date" {...bind('start_date')} /></Field>
              <Field id="f-end_date" label="Fin" required error={show('end_date')}><Input type="date" {...bind('end_date')} min={form.start_date} /></Field>
            </div>
            <Field id="f-room_code" label="Salle (réservation R13)" hint={!form.start_date ? 'Renseignez les dates pour vérifier la disponibilité.' : room ? (room.available ? `Disponible — ${room.capacity} places` : undefined) : undefined}
              error={room && !room.available ? `Salle déjà réservée à ces dates : ${room.conflicts.join(', ')}` : undefined}>
              <Select {...bind('room_code')} onChange={(e) => { set('room_code', e.target.value); const r = rooms.find((x) => x.code === e.target.value); if (r && !form.venue) set('venue', r.name); }}>
                <option value="">— Aucune / hors campus —</option>
                {rooms.map((r) => <option key={r.code} value={r.code}>{r.name} ({r.capacity} pl.){r.available ? '' : ' — occupée'}</option>)}
              </Select>
            </Field>
            <Field id="f-venue" label="Lieu" required error={show('venue')}><Input {...bind('venue')} /></Field>
          </fieldset>

          <fieldset className="form-section">
            <legend>Contenu scientifique</legend>
            <Field id="f-objectives" label="Objectifs" required error={show('objectives')} hint="Un objectif par ligne."><Textarea rows={4} {...bind('objectives')} /></Field>
            <Field id="f-description" label="Présentation (page publique)"><Textarea rows={5} {...bind('description')} /></Field>
            <Field id="f-description_en" label="Présentation en anglais"><Textarea rows={3} {...bind('description_en')} /></Field>
            <div className={`field${themeErr ? ' has-error' : ''}`}>
              <span className="label" id="themes-label">Thèmes<span className="req"> *</span></span>
              <ul className="theme-list" aria-labelledby="themes-label">
                {form.themes.map((t, i) => (
                  <li key={i}>
                    <span className="theme-n">{i + 1}</span>
                    <input aria-label={`Thème ${i + 1}`} value={t.label} placeholder="Intitulé du thème" onBlur={() => setTouched((x) => ({ ...x, themes: true }))}
                      onChange={(e) => set('themes', form.themes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                    <input aria-label={`Thème ${i + 1} en anglais`} value={t.label_en ?? ''} placeholder="Anglais (facultatif)"
                      onChange={(e) => set('themes', form.themes.map((x, j) => (j === i ? { ...x, label_en: e.target.value } : x)))} />
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Retirer le thème ${i + 1}`} disabled={form.themes.length === 1}
                      onClick={() => set('themes', form.themes.filter((_, j) => j !== i))}>Retirer</button>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn-sm" onClick={() => set('themes', [...form.themes, { label: '' }])}>Ajouter un thème</button>
              {themeErr && <p className="error">{errors.themes}</p>}
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend>Appel à communications</legend>
            <div className="grid-2">
              <Field id="f-cfp_open" label="Ouverture de l’appel" required error={show('cfp_open')}><Input type="date" {...bind('cfp_open')} /></Field>
              <Field id="f-cfp_deadline" label="Date limite de soumission" required error={show('cfp_deadline')}><Input type="date" {...bind('cfp_deadline')} /></Field>
              <Field id="f-review_deadline" label="Date limite d’évaluation" error={show('review_deadline')}><Input type="date" {...bind('review_deadline')} /></Field>
              <Field id="f-notification_date" label="Notification aux auteurs"><Input type="date" {...bind('notification_date')} /></Field>
            </div>
            <Field id="f-reviewers_per_submission" label="Évaluateurs par soumission" required error={show('reviewers_per_submission')} hint="2 par défaut. Assignation automatique à la clôture, sans conflit d’intérêt.">
              <Input type="number" min={1} max={5} {...bind('reviewers_per_submission')} className="w-small" />
            </Field>
            <Field id="f-submission_format" label="Format des soumissions"><Textarea rows={3} {...bind('submission_format')} placeholder="Nombre de pages, gabarit, langue, anonymisation du PDF…" /></Field>
          </fieldset>

          <fieldset className="form-section">
            <legend>Budget et inscriptions</legend>
            <Field id="f-budget_requested" label="Budget prévisionnel (DA)" required error={show('budget_requested')}><Input type="number" min={0} step={1000} {...bind('budget_requested')} /></Field>
            <div className="grid-3">
              <Field id="f-fee_presenter" label="Tarif présentateur (DA)" required error={show('fee_presenter')}><Input type="number" min={0} {...bind('fee_presenter')} /></Field>
              <Field id="f-fee_listener" label="Tarif auditeur (DA)" required error={show('fee_listener')}><Input type="number" min={0} {...bind('fee_listener')} /></Field>
              <Field id="f-fee_student" label="Tarif étudiant (DA)" required error={show('fee_student')}><Input type="number" min={0} {...bind('fee_student')} /></Field>
            </div>
            <Field id="f-housing_quota" label="Places en résidence universitaire" hint="0 si aucun hébergement proposé."><Input type="number" min={0} {...bind('housing_quota')} className="w-small" /></Field>
          </fieldset>
        </form>

        <aside className="form-aside">
          <div className="card sticky">
            <h2>Dossier</h2>
            <p className="small save-state" aria-live="polite">
              {saveState.saving ? 'Enregistrement…' : saveState.error ? <span className="text-err">{saveState.error}</span>
                : saveState.at ? `Brouillon enregistré · ${dateTime(saveState.at)}` : 'Brouillon local (non encore enregistré)'}
            </p>
            {errorCount === 0 ? <p className="text-ok small">Le dossier est complet.</p> : (
              <>
                <p className="small">{errorCount} point(s) à compléter :</p>
                <ul className="checklist">{Object.entries(errors).slice(0, 8).map(([k, v]) => <li key={k}><a href={`#f-${k === 'themes' ? 'themes' : k}`} onClick={() => setTouched((t) => ({ ...t, [k]: true }))}>{v}</a></li>)}</ul>
              </>
            )}
            <div className="stack">
              <button type="button" className="btn btn-primary btn-block" onClick={submitProposal}>{status === 'returned' ? 'Transmettre la version corrigée' : 'Soumettre la proposition'}</button>
              <button type="button" className="btn btn-block" onClick={() => save(true)}>Enregistrer le brouillon</button>
            </div>
            <p className="small muted">Circuit : avis motivé de la faculté (N2), puis validation budgétaire du rectorat (N3). La page publique est générée après N3.</p>
            {eventId && <p className="small"><Link to={`/events/${eventId}`}>Voir la fiche</Link></p>}
          </div>
        </aside>
      </div>
    </>
  );
}
