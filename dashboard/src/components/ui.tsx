import { createContext, useCallback, useContext, useState, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { dateTime, statusTone } from '../lib/format';

export function PageHeader({ title, kicker, actions, children }: { title: ReactNode; kicker?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        {kicker && <p className="kicker">{kicker}</p>}
        <h1>{title}</h1>
        {children && <div className="page-sub">{children}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Status({ status, label }: { status: string; label?: string }) {
  return <span className={`status status-${statusTone(status)}`}>{label ?? status}</span>;
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && <div className="card-head">{title && <h2>{title}</h2>}{actions}</div>}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return <div className="stat"><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong>{hint && <span className="stat-hint">{hint}</span>}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Loading() {
  return <div className="loading" role="status">Chargement…</div>;
}

export function ErrorBox({ error }: { error: { message: string } | null }) {
  if (!error) return null;
  return <div className="alert alert-err" role="alert">{error.message}</div>;
}

type FieldProps = { label: string; error?: string; hint?: ReactNode; required?: boolean; id: string; children?: ReactNode };
export function Field({ label, error, hint, required, id, children }: FieldProps) {
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true"> *</span>}</label>
      {children}
      {hint && !error && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="error" id={`${id}-err`}>{error}</p>}
    </div>
  );
}

export const Input = ({ invalid, ...p }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) =>
  <input {...p} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${p.id}-err` : undefined} />;
export const Textarea = ({ invalid, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) =>
  <textarea {...p} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${p.id}-err` : undefined} />;
export const Select = ({ invalid, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) =>
  <select {...p} aria-invalid={invalid || undefined} />;

export type Step = { key: string; label: string; state: 'done' | 'current' | 'upcoming'; at?: string | null; note?: string | null; rejected?: boolean };
export function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol className="timeline">
      {steps.map((s) => (
        <li key={s.key} className={`${s.state}${s.rejected ? ' rejected' : ''}`}>
          <span className="dot" aria-hidden="true" />
          <div>
            <strong>{s.label}</strong>
            <span className="sr-only"> — {s.state === 'done' ? 'terminé' : s.state === 'current' ? 'en cours' : 'à venir'}</span>
            {s.at && <time>{dateTime(s.at)}</time>}
            {s.note && <p>{s.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AuditLog({ log }: { log: { id: number; action: string; actor_label: string; created_at: string }[] }) {
  if (!log.length) return <Empty>Aucune action enregistrée.</Empty>;
  return (
    <table className="table table-compact">
      <thead><tr><th>Date</th><th>Action</th><th>Auteur</th></tr></thead>
      <tbody>{[...log].reverse().map((l) => <tr key={l.id}><td className="nowrap muted">{dateTime(l.created_at)}</td><td>{l.action}</td><td>{l.actor_label}</td></tr>)}</tbody>
    </table>
  );
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="back" to={to}>← {children}</Link>;
}

// --- Notifications éphémères ---
type Toast = { id: number; text: string; tone: 'ok' | 'err' };
const ToastCtx = createContext<(text: string, tone?: 'ok' | 'err') => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast toast-${t.tone}`}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
