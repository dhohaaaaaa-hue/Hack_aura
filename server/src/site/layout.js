import { config } from '../config.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const T = {
  fr: {
    events: 'Manifestations', verify: 'Vérifier un document', login: 'Espace personnel', dashboard: 'Tableau de bord',
    upcoming: 'Manifestations à venir', past: 'Manifestations passées', none: 'Aucune manifestation publiée pour le moment.',
    register: "S'inscrire", submit: 'Soumettre une communication', cfpOpen: 'Appel à communications ouvert',
    cfpClosed: 'Appel à communications clos', cfpSoon: "Ouverture de l'appel le", about: 'Présentation', objectives: 'Objectifs',
    themes: 'Thèmes', dates: 'Dates clés', committee: 'Comité scientifique', program: 'Programme', fees: "Droits d'inscription",
    format: 'Format des soumissions', president: 'Président', reviewer: 'Membre', venue: 'Lieu', organizer: 'Organisation',
    cfpOpenDate: "Ouverture de l'appel", deadline: 'Date limite de soumission', notification: 'Notification aux auteurs',
    eventDates: 'Tenue de la manifestation', presenter: 'Présentateur', listener: 'Auditeur', student: 'Étudiant',
    housing: 'Hébergement en résidence universitaire', housingLeft: 'places restantes', programSoon: 'Le programme sera publié après la sélection des communications.',
    footer: 'Plateforme R6 — Manifestations scientifiques', ended: 'Manifestation terminée', free: 'Gratuit', perNight: '',
  },
  en: {
    events: 'Events', verify: 'Verify a document', login: 'Sign in', dashboard: 'Dashboard',
    upcoming: 'Upcoming events', past: 'Past events', none: 'No event has been published yet.',
    register: 'Register', submit: 'Submit a paper', cfpOpen: 'Call for papers open', cfpClosed: 'Call for papers closed',
    cfpSoon: 'Call opens on', about: 'About', objectives: 'Objectives', themes: 'Topics', dates: 'Important dates',
    committee: 'Scientific committee', program: 'Programme', fees: 'Registration fees', format: 'Submission guidelines',
    president: 'Chair', reviewer: 'Member', venue: 'Venue', organizer: 'Organised by', cfpOpenDate: 'Call opens',
    deadline: 'Submission deadline', notification: 'Author notification', eventDates: 'Event dates', presenter: 'Presenter',
    listener: 'Attendee', student: 'Student', housing: 'University residence accommodation', housingLeft: 'places left',
    programSoon: 'The programme will be published once papers are selected.', footer: 'R6 Platform — Scientific events',
    ended: 'Event over', free: 'Free', perNight: '',
  },
};

export const EVENT_TYPES_I18N = {
  fr: { conf_nat: 'Conférence nationale', conf_int: 'Conférence internationale', journee: "Journée d'étude", workshop: 'Workshop', seminaire: 'Séminaire' },
  en: { conf_nat: 'National conference', conf_int: 'International conference', journee: 'Study day', workshop: 'Workshop', seminaire: 'Seminar' },
};

export function fmtDay(d, lang = 'fr') {
  if (!d) return '—';
  return new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}
export function fmtRange(a, b, lang = 'fr') {
  if (!a) return '';
  if (!b || a.slice(0, 10) === b.slice(0, 10)) return fmtDay(a, lang);
  return `${fmtDay(a, lang)} – ${fmtDay(b, lang)}`;
}
export const money = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ')} DA`;

export function layout({ title, body, lang = 'fr', user = null, path = '/', description = '' }) {
  const t = T[lang];
  const other = lang === 'fr' ? 'en' : 'fr';
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — ${esc(config.university)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
<link rel="stylesheet" href="/assets/site.css">
</head>
<body>
<a class="skip" href="#main">${lang === 'fr' ? 'Aller au contenu' : 'Skip to content'}</a>
<header class="site-header">
  <div class="wrap bar">
    <a class="brand" href="/"><span class="mark" aria-hidden="true">R6</span><span><strong>${esc(config.university)}</strong><small>${lang === 'fr' ? 'Manifestations scientifiques' : 'Scientific events'}</small></span></a>
    <nav aria-label="${lang === 'fr' ? 'Navigation principale' : 'Main navigation'}">
      <a href="/"${path === '/' ? ' aria-current="page"' : ''}>${t.events}</a>
      <a href="/verify"${path.startsWith('/verify') ? ' aria-current="page"' : ''}>${t.verify}</a>
      <a href="?lang=${other}" class="lang" hreflang="${other}" lang="${other}">${other.toUpperCase()}</a>
      <a class="btn btn-small" href="/dashboard/">${user ? t.dashboard : t.login}</a>
    </nav>
  </div>
</header>
<main id="main">${body}</main>
<footer class="site-footer"><div class="wrap"><span>${esc(config.university)} · ${t.footer}</span><a href="/api/docs">API</a></div></footer>
</body>
</html>`;
}
