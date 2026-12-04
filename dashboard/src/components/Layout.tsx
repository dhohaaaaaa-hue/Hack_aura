import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, canScan, canSeeDirectory } from '../lib/auth';
import { api } from '../lib/api';

type Item = { to: string; label: string; show: boolean; badge?: number; end?: boolean };

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/notifications').then((d) => alive && setUnread(d.unread)).catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, [loc.pathname]);
  useEffect(() => setOpen(false), [loc.pathname]);

  if (!user) return null;
  const r = user.role;
  const items: Item[] = [
    { to: '/', label: 'Vue d’ensemble', show: true, end: true },
    { to: '/events', label: 'Manifestations', show: r !== 'student' },
    { to: '/reviews', label: 'Mes évaluations', show: !['student', 'ats'].includes(r) },
    { to: '/submissions', label: 'Mes soumissions', show: !['ats', 'rector', 'dean'].includes(r) },
    { to: '/registrations', label: 'Mes inscriptions', show: true },
    { to: '/checkin', label: 'Contrôle des badges', show: canScan(user) },
    { to: '/directory', label: 'Annuaire', show: canSeeDirectory(user) },
    { to: '/notifications', label: 'Notifications', show: true, badge: unread },
  ];

  return (
    <div className={`shell${open ? ' nav-open' : ''}`}>
      <a className="skip" href="#content">Aller au contenu</a>
      <aside className="sidebar" aria-label="Navigation du tableau de bord">
        <div className="side-brand">
          <span className="mark" aria-hidden="true">R6</span>
          <div><strong>Manifestations</strong><small>Tableau de bord</small></div>
        </div>
        <nav>
          {items.filter((i) => i.show).map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end}>
              <span>{i.label}</span>
              {!!i.badge && <span className="count" aria-label={`${i.badge} non lues`}>{i.badge}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <a href="/" className="side-link">Site public ↗</a>
          <div className="me">
            <strong>{user.title ? `${user.title} ` : ''}{user.first_name} {user.last_name}</strong>
            <span>{user.role_label} · {user.role_code}</span>
            <span className="mono small">{user.login}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={async () => { await logout(); nav('/login'); }}>Se déconnecter</button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <button className="btn btn-ghost btn-sm menu-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>Menu</button>
          <span className="topbar-title">R6 — Manifestations scientifiques</span>
        </div>
        <main id="content" className="content"><Outlet /></main>
      </div>
      {open && <div className="backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
    </div>
  );
}
