// Site public (rendu serveur) — EV-04 page publique, IN-01..05 parcours participant, vérification QR
import { Router } from 'express';
import { all, one } from '../db.js';
import { layout, esc, T, EVENT_TYPES_I18N, fmtDay, fmtRange, money } from './layout.js';
import { cfpState, committeeOf, themesOf } from '../services/events.js';
import { registerParticipant, registrationView, verifyDocument, checkIn, CATEGORIES } from '../routes/registrations.js';
import { initiatePayment, PROVIDERS } from '../services/payments.js';
import { programOf } from '../routes/events.js';
import { canManageEvent } from '../rbac.js';
import { fmtDateTime } from '../services/pdf.js';

const r = Router();
const PUBLIC_STATUSES = ['published', 'closed', 'archived'];

// Langue : ?lang= puis cookie
r.use((req, res, next) => {
  let lang = req.query.lang;
  if (lang === 'fr' || lang === 'en') res.cookie('lang', lang, { maxAge: 365 * 86400e3, sameSite: 'lax' });
  else lang = req.cookies?.lang === 'en' ? 'en' : 'fr';
  req.lang = lang;
  next();
});

// Micro-cache des pages publiques (pic de trafic à l'ouverture des inscriptions)
const cache = new Map();
const TTL = 15_000;
function cached(key, render) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.html;
  const html = render();
  cache.set(key, { html, exp: Date.now() + TTL });
  if (cache.size > 500) cache.clear();
  return html;
}
export const invalidatePublicCache = () => cache.clear();

const page = (req, opts) => layout({ lang: req.lang, user: req.user, path: req.path, ...opts });
const tr = (req) => T[req.lang];
const pick = (ev, field, lang) => (lang === 'en' && ev[`${field}_en`]) || ev[field];

function eventCard(ev, lang) {
  const t = T[lang];
  const state = cfpState(ev);
  const badge = ev.status !== 'published' ? `<span class="tag muted">${t.ended}</span>`
    : state === 'open' ? `<span class="tag ok">${t.cfpOpen}</span>` : state === 'closed' ? `<span class="tag">${t.cfpClosed}</span>` : '';
  return `<article class="event-row">
    <div class="date"><span>${esc(fmtDay(ev.start_date, lang).split(' ').slice(0, 2).join(' '))}</span><small>${esc((ev.start_date || '').slice(0, 4))}</small></div>
    <div class="body">
      <p class="kicker">${esc(EVENT_TYPES_I18N[lang][ev.type])}${ev.unit ? ` · ${esc(ev.unit)}` : ''}</p>
      <h3><a href="/e/${esc(ev.slug)}">${esc(pick(ev, 'title', lang))}</a></h3>
      <p class="meta">${esc(fmtRange(ev.start_date, ev.end_date, lang))} · ${esc(ev.venue)}</p>
    </div>
    <div class="aside">${badge}</div>
  </article>`;
}

r.get('/', (req, res) => {
  const t = tr(req);
  res.set('Cache-Control', 'public, max-age=15');
  res.send(cached(`home:${req.lang}:${!!req.user}`, () => {
    const events = all(`SELECT e.*, u.name AS unit FROM events e LEFT JOIN units u ON u.id = e.unit_id
                        WHERE e.status IN ('published','closed','archived') ORDER BY e.start_date`);
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = events.filter((e) => e.status === 'published' && (e.end_date || '') >= today);
    const past = events.filter((e) => !upcoming.includes(e)).reverse();
    const intro = req.lang === 'fr'
      ? 'Conférences, journées d’étude, workshops et séminaires organisés par les laboratoires, départements et facultés. Consultez les appels à communications, inscrivez-vous et retrouvez vos documents.'
      : 'Conferences, study days, workshops and seminars organised by our laboratories, departments and faculties. Browse calls for papers, register and download your documents.';
    return page(req, {
      title: t.events,
      body: `<section class="intro"><div class="wrap"><h1>${req.lang === 'fr' ? 'Manifestations scientifiques' : 'Scientific events'}</h1><p>${intro}</p></div></section>
      <section class="wrap section"><h2 class="section-title">${t.upcoming}</h2>
        ${upcoming.length ? upcoming.map((e) => eventCard(e, req.lang)).join('') : `<p class="empty">${t.none}</p>`}
      </section>
      ${past.length ? `<section class="wrap section"><h2 class="section-title">${t.past}</h2>${past.map((e) => eventCard(e, req.lang)).join('')}</section>` : ''}`,
    });
  }));
});

function loadPublicEvent(slug) {
  const ev = one(`SELECT e.*, u.name AS unit, o.first_name || ' ' || o.last_name AS organizer_name, o.title AS organizer_title
                  FROM events e LEFT JOIN units u ON u.id = e.unit_id JOIN users o ON o.id = e.organizer_id WHERE e.slug = ?`, slug);
  return ev && PUBLIC_STATUSES.includes(ev.status) ? ev : null;
}

const notFound = (req, res) => res.status(404).send(page(req, {
  title: req.lang === 'fr' ? 'Page introuvable' : 'Not found',
  body: `<section class="wrap section narrow"><h1>${req.lang === 'fr' ? 'Page introuvable' : 'Page not found'}</h1>
  <p>${req.lang === 'fr' ? "Cette manifestation n'existe pas ou n'a pas encore été validée par le rectorat." : 'This event does not exist or has not been approved yet.'}</p><p><a href="/">← ${tr(req).events}</a></p></section>`,
}));

// EV-04 — page publique générée à partir des données (publiée seulement après validation N3)
r.get('/e/:slug', (req, res) => {
  const ev = loadPublicEvent(req.params.slug);
  if (!ev) return notFound(req, res);
  res.set('Cache-Control', 'public, max-age=15');
  res.send(cached(`ev:${ev.id}:${req.lang}:${ev.updated_at}:${!!req.user}`, () => renderEvent(req, ev)));
});

function renderEvent(req, ev) {
  const t = tr(req); const lang = req.lang;
  const themes = themesOf(ev.id);
  const committee = committeeOf(ev.id);
  const program = programOf(ev.id).filter((p) => p.session_label);
  const state = cfpState(ev);
  const housingLeft = ev.housing_quota - one('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND housing = 1', ev.id).n;
  const open = ev.status === 'published';
  const sessions = new Map();
  for (const p of program) { if (!sessions.has(p.session_label)) sessions.set(p.session_label, []); sessions.get(p.session_label).push(p); }
  const keyDates = [
    [t.cfpOpenDate, ev.cfp_open], [t.deadline, ev.cfp_deadline], [t.notification, ev.notification_date], [t.eventDates, ev.start_date],
  ].filter(([, d]) => d);
  const today = new Date().toISOString().slice(0, 10);

  return page(req, {
    title: pick(ev, 'title', lang),
    description: (pick(ev, 'description', lang) || ev.objectives || '').slice(0, 160),
    body: `
<section class="event-hero"><div class="wrap">
  <p class="kicker">${esc(EVENT_TYPES_I18N[lang][ev.type])}${ev.unit ? ` · ${esc(ev.unit)}` : ''}</p>
  <h1>${esc(pick(ev, 'title', lang))}</h1>
  <p class="facts"><span>${esc(fmtRange(ev.start_date, ev.end_date, lang))}</span><span>${esc(ev.venue)}</span></p>
  <div class="actions">
    ${open ? `<a class="btn" href="/e/${esc(ev.slug)}/inscription">${t.register}</a>` : `<span class="tag muted">${t.ended}</span>`}
    ${state === 'open' ? `<a class="btn btn-outline" href="/dashboard/submit/${ev.id}">${t.submit}</a>` : ''}
    <span class="cfp-state">${state === 'open' ? `${t.cfpOpen} — ${t.deadline.toLowerCase()} : ${esc(fmtDay(ev.cfp_deadline, lang))}` : state === 'closed' ? t.cfpClosed : state === 'not_open' ? `${t.cfpSoon} ${esc(fmtDay(ev.cfp_open, lang))}` : ''}</span>
  </div>
</div></section>
<div class="wrap event-grid">
  <div class="main-col">
    <section class="section" id="presentation"><h2 class="section-title">${t.about}</h2>
      ${(pick(ev, 'description', lang) || '').split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('')}
      ${ev.objectives ? `<h3>${t.objectives}</h3>${ev.objectives.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}` : ''}
    </section>
    <section class="section" id="themes"><h2 class="section-title">${t.themes}</h2>
      <ol class="themes">${themes.map((th) => `<li>${esc(pick(th, 'label', lang))}</li>`).join('')}</ol>
    </section>
    ${ev.submission_format ? `<section class="section"><h2 class="section-title">${t.format}</h2>${ev.submission_format.split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}</section>` : ''}
    <section class="section" id="programme"><h2 class="section-title">${t.program}</h2>
      ${sessions.size ? [...sessions].map(([label, items]) => `<div class="session"><h3>${esc(label)}</h3><table class="program"><tbody>
        ${items.map((p) => `<tr><td class="slot">${esc(p.slot || '')}</td><td><strong>${esc(p.title)}</strong><br><span class="muted">${esc(p.authors)}</span></td></tr>`).join('')}
      </tbody></table></div>`).join('') : `<p class="muted">${t.programSoon}</p>`}
    </section>
    <section class="section" id="comite"><h2 class="section-title">${t.committee}</h2>
      <ul class="committee">${committee.map((m) => `<li><span class="name">${esc(m.title ? m.title + ' ' : '')}${esc(m.first_name)} ${esc(m.last_name)}</span>
        <span class="muted">${esc(m.institution || '')}</span>${m.role === 'president' ? `<span class="tag">${t.president}</span>` : ''}</li>`).join('')}</ul>
    </section>
  </div>
  <aside class="side-col">
    <section class="panel"><h2>${t.dates}</h2>
      <ul class="dates">${keyDates.map(([k, d]) => `<li class="${(d || '').slice(0, 10) < today ? 'past' : ''}"><span>${esc(k)}</span><strong>${esc(k === t.eventDates ? fmtRange(ev.start_date, ev.end_date, lang) : fmtDay(d, lang))}</strong></li>`).join('')}</ul>
    </section>
    <section class="panel"><h2>${t.fees}</h2>
      <table class="fees"><tbody>
        ${CATEGORIES.map((c) => `<tr><th scope="row">${t[c]}</th><td>${ev[`fee_${c}`] > 0 ? money(ev[`fee_${c}`]) : t.free}</td></tr>`).join('')}
      </tbody></table>
      ${ev.housing_quota > 0 ? `<p class="small">${t.housing} : <strong>${Math.max(0, housingLeft)}</strong> ${t.housingLeft}</p>` : ''}
      ${open ? `<a class="btn btn-block" href="/e/${esc(ev.slug)}/inscription">${t.register}</a>` : ''}
    </section>
    <section class="panel"><h2>${t.organizer}</h2>
      <p>${esc(ev.organizer_title ? ev.organizer_title + ' ' : '')}${esc(ev.organizer_name)}<br><span class="muted">${esc(ev.unit || '')}</span></p>
      <p class="small"><span class="muted">${t.venue} :</span> ${esc(ev.venue)}</p>
    </section>
  </aside>
</div>`,
  });
}

// IN-01 — formulaire d'inscription par catégorie
const L = {
  fr: { title: 'Inscription', first: 'Prénom', last: 'Nom', email: 'Adresse e-mail', phone: 'Téléphone (facultatif)', aff: 'Établissement / organisme',
    cat: 'Catégorie', total: 'Montant à régler', housing: 'Je souhaite un hébergement en résidence universitaire', nights: 'Nombre de nuits',
    cont: 'Continuer vers le paiement', noAccount: 'Aucun compte n’est nécessaire : vous recevrez vos documents par e-mail.', full: 'complet',
    already: 'Vous êtes déjà inscrit(e) et votre paiement est confirmé.', see: 'Voir mon inscription', required: 'requis' },
  en: { title: 'Registration', first: 'First name', last: 'Last name', email: 'Email address', phone: 'Phone (optional)', aff: 'Institution / organisation',
    cat: 'Category', total: 'Amount due', housing: 'I need accommodation in the university residence', nights: 'Number of nights',
    cont: 'Continue to payment', noAccount: 'No account needed: your documents will be sent by email.', full: 'full',
    already: 'You are already registered and your payment is confirmed.', see: 'View my registration', required: 'required' },
};

function registrationForm(req, ev, values = {}, errors = {}, banner = '') {
  const t = tr(req); const l = L[req.lang];
  const housingLeft = ev.housing_quota - one('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND housing = 1', ev.id).n;
  const u = req.user;
  const v = { first_name: u?.first_name, last_name: u?.last_name, email: u?.email, affiliation: u ? one('SELECT name FROM institutions WHERE id = ?', u.institution_id)?.name : '',
    category: u?.role === 'student' ? 'student' : 'listener', ...values };
  const field = (name, label, type = 'text', opts = '') => `<div class="field${errors[name] ? ' has-error' : ''}">
    <label for="f-${name}">${label}</label>
    <input id="f-${name}" name="${name}" type="${type}" value="${esc(v[name] ?? '')}" ${opts} ${errors[name] ? `aria-invalid="true" aria-describedby="e-${name}"` : ''}>
    ${errors[name] ? `<p class="error" id="e-${name}">${esc(errors[name])}</p>` : ''}</div>`;
  return page(req, {
    title: `${l.title} — ${pick(ev, 'title', req.lang)}`,
    body: `<section class="wrap section narrow">
  <p class="crumb"><a href="/e/${esc(ev.slug)}">← ${esc(pick(ev, 'title', req.lang))}</a></p>
  <h1>${l.title}</h1>
  <p class="muted">${l.noAccount}</p>
  ${banner}
  <form method="post" class="form" novalidate>
    <div class="grid-2">${field('first_name', l.first, 'text', 'required autocomplete="given-name"')}${field('last_name', l.last, 'text', 'required autocomplete="family-name"')}</div>
    ${field('email', l.email, 'email', 'required autocomplete="email"')}
    <div class="grid-2">${field('affiliation', l.aff, 'text', 'autocomplete="organization"')}${field('phone', l.phone, 'tel', 'autocomplete="tel"')}</div>
    <fieldset class="field categories${errors.category ? ' has-error' : ''}"><legend>${l.cat}</legend>
      ${CATEGORIES.map((c) => `<label class="choice"><input type="radio" name="category" value="${c}" data-fee="${ev[`fee_${c}`]}" ${v.category === c ? 'checked' : ''} required>
        <span class="label">${t[c]}</span><span class="price">${ev[`fee_${c}`] > 0 ? money(ev[`fee_${c}`]) : t.free}</span></label>`).join('')}
      ${errors.category ? `<p class="error">${esc(errors.category)}</p>` : ''}
    </fieldset>
    ${ev.housing_quota > 0 ? `<fieldset class="field housing${errors.housing || errors.housing_nights ? ' has-error' : ''}">
      <label class="check"><input type="checkbox" name="housing" value="1" ${v.housing ? 'checked' : ''} ${housingLeft <= 0 && !v.housing ? 'disabled' : ''}> ${l.housing}
        <span class="muted">(${housingLeft > 0 ? `${housingLeft} ${t.housingLeft}` : l.full})</span></label>
      <div class="nights"><label for="f-nights">${l.nights}</label><input id="f-nights" name="housing_nights" type="number" min="1" max="7" value="${esc(v.housing_nights ?? 1)}"></div>
      ${errors.housing || errors.housing_nights ? `<p class="error">${esc(errors.housing || errors.housing_nights)}</p>` : ''}
    </fieldset>` : ''}
    <div class="total"><span>${l.total}</span><strong id="total" aria-live="polite">${money(ev[`fee_${v.category}`] ?? 0)}</strong></div>
    <button class="btn btn-block" type="submit">${l.cont}</button>
  </form>
  <script>
    document.querySelectorAll('input[name=category]').forEach(function (el) {
      el.addEventListener('change', function () {
        var f = Number(el.dataset.fee); document.getElementById('total').textContent = f > 0 ? f.toLocaleString('fr-FR').replace(/\\u202f|\\u00a0/g, ' ') + ' DA' : '${t.free}';
      });
    });
  </script>
</section>`,
  });
}

r.get('/e/:slug/inscription', (req, res) => {
  const ev = loadPublicEvent(req.params.slug);
  if (!ev || ev.status !== 'published') return notFound(req, res);
  res.send(registrationForm(req, ev));
});

r.post('/e/:slug/inscription', (req, res) => {
  const ev = loadPublicEvent(req.params.slug);
  if (!ev || ev.status !== 'published') return notFound(req, res);
  try {
    const { registration } = registerParticipant(ev, req.body, req.user);
    invalidatePublicCache();
    res.redirect(303, `/e/${ev.slug}/inscription/${registration.reference}`);
  } catch (e) {
    if (e.existing) {
      const l = L[req.lang];
      return res.status(409).send(registrationForm(req, ev, req.body, {}, `<div class="notice">${l.already} <a href="/e/${ev.slug}/inscription/${e.existing.reference}">${l.see}</a></div>`));
    }
    res.status(e.status || 400).send(registrationForm(req, ev, req.body, e.fields || {}, e.fields ? '' : `<div class="notice error">${esc(e.message)}</div>`));
  }
});

// Suivi de l'inscription (W3) : paiement, reçu, badge, attestation
function timeline(steps) {
  return `<ol class="timeline">${steps.map((s) => `<li class="${s.state}"><span class="dot" aria-hidden="true"></span><div>
    <strong>${esc(s.label)}</strong>${s.at ? `<time>${esc(fmtDateTime(s.at))}</time>` : ''}${s.note ? `<p class="small muted">${esc(s.note)}</p>` : ''}</div>
    <span class="sr-only">${s.state === 'done' ? 'terminé' : s.state === 'current' ? 'en cours' : 'à venir'}</span></li>`).join('')}</ol>`;
}

r.get('/e/:slug/inscription/:ref', (req, res) => {
  const reg = one('SELECT * FROM registrations WHERE reference = ?', req.params.ref);
  const ev = loadPublicEvent(req.params.slug);
  if (!reg || !ev || reg.event_id !== ev.id) return notFound(req, res);
  const v = registrationView(reg);
  const fr = req.lang === 'fr';
  const pay = req.query.pay;
  const flash = pay === 'success' ? `<div class="notice ok">${fr ? 'Paiement accepté. Votre reçu et votre badge sont disponibles ci-dessous.' : 'Payment accepted. Your receipt and badge are available below.'}</div>`
    : pay === 'failed' ? `<div class="notice error">${fr ? 'Le paiement a été refusé. Votre inscription est conservée « en attente de paiement » : vous pouvez réessayer.' : 'Payment declined. Your registration is kept as pending: you can try again.'}</div>`
      : pay === 'timeout' ? `<div class="notice warn">${fr ? 'La passerelle de paiement n’a pas répondu. Votre inscription est conservée en attente ; relancez le paiement.' : 'The payment gateway did not respond. Your registration is kept pending; please retry.'}</div>` : '';
  const docs = Object.entries(v.documents);
  const docLabel = { receipt: fr ? 'Reçu de paiement' : 'Payment receipt', badge: fr ? 'Badge nominatif' : 'Name badge', certificate: fr ? 'Attestation de participation' : 'Certificate of attendance' };
  res.set('Cache-Control', 'no-store');
  res.send(page(req, {
    title: fr ? 'Mon inscription' : 'My registration',
    body: `<section class="wrap section narrow">
  <p class="crumb"><a href="/e/${esc(ev.slug)}">← ${esc(pick(ev, 'title', req.lang))}</a></p>
  <h1>${fr ? 'Mon inscription' : 'My registration'}</h1>
  ${flash}
  <div class="summary">
    <dl>
      <dt>${fr ? 'Référence' : 'Reference'}</dt><dd class="mono">${esc(v.reference)}</dd>
      <dt>${fr ? 'Participant' : 'Participant'}</dt><dd>${esc(v.first_name)} ${esc(v.last_name)}</dd>
      <dt>${fr ? 'Catégorie' : 'Category'}</dt><dd>${esc(tr(req)[v.category])}</dd>
      <dt>${fr ? 'Montant' : 'Amount'}</dt><dd>${v.fee > 0 ? money(v.fee) : tr(req).free}</dd>
      <dt>${fr ? 'Statut' : 'Status'}</dt><dd>${v.payment_status === 'paid' ? `<span class="tag ok">${fr ? 'Payé' : 'Paid'}</span>` : `<span class="tag warn">${fr ? 'En attente de paiement' : 'Awaiting payment'}</span>`}
        ${v.present ? ` <span class="tag">${fr ? 'Présent' : 'Checked in'}</span>` : ''}</dd>
      ${v.housing ? `<dt>${fr ? 'Hébergement' : 'Accommodation'}</dt><dd>${v.housing_nights} ${fr ? 'nuit(s) en résidence universitaire' : 'night(s)'}</dd>` : ''}
    </dl>
  </div>
  ${v.payment_status !== 'paid' && ev.status === 'published' ? `<form method="post" action="/e/${esc(ev.slug)}/inscription/${esc(v.reference)}/payer" class="pay">
    <h2>${fr ? 'Paiement en ligne' : 'Online payment'}</h2>
    <fieldset class="providers"><legend class="sr-only">${fr ? 'Moyen de paiement' : 'Payment method'}</legend>
      ${PROVIDERS.map((p, i) => `<label class="choice"><input type="radio" name="provider" value="${p}" ${i === 0 ? 'checked' : ''}><span class="label">${p === 'CIB' ? 'Carte CIB' : p === 'Dahabia' ? 'Carte Edahabia' : 'SATIM (autre carte)'}</span></label>`).join('')}
    </fieldset>
    <button class="btn" type="submit">${fr ? `Payer ${money(v.fee)}` : `Pay ${money(v.fee)}`}</button>
    <p class="small muted">${fr ? 'Vous serez redirigé(e) vers la passerelle de paiement (simulée).' : 'You will be redirected to the (simulated) payment gateway.'}</p>
  </form>` : ''}
  ${docs.length ? `<section class="docs"><h2>${fr ? 'Mes documents' : 'My documents'}</h2><ul>${docs.map(([k, href]) => `<li><a href="${href}" target="_blank" rel="noopener">${docLabel[k]}</a><span class="muted small">PDF · QR Code</span></li>`).join('')}</ul></section>` : ''}
  <section><h2>${fr ? 'Suivi' : 'Progress'}</h2>${timeline(v.timeline)}</section>
  ${v.payments.length ? `<details class="small"><summary>${fr ? 'Historique des transactions' : 'Transaction history'} (${v.payments.length})</summary>
    <table class="table"><thead><tr><th>Transaction</th><th>${fr ? 'Moyen' : 'Method'}</th><th>${fr ? 'Statut' : 'Status'}</th><th>Date</th></tr></thead><tbody>
    ${v.payments.map((p) => `<tr><td class="mono">${esc(p.transaction_ref)}</td><td>${esc(p.provider)}</td><td>${{ initiated: fr ? 'Initiée' : 'Initiated', succeeded: fr ? 'Acceptée' : 'Accepted', failed: fr ? 'Refusée' : 'Declined', timeout: fr ? 'Sans réponse' : 'No response' }[p.status]}</td><td>${esc(fmtDateTime(p.created_at))}</td></tr>`).join('')}
    </tbody></table></details>` : ''}
  <p class="small muted">${fr ? 'Conservez cette page : son adresse vous permet de retrouver vos documents.' : 'Bookmark this page to retrieve your documents later.'}</p>
</section>`,
  }));
});

r.post('/e/:slug/inscription/:ref/payer', (req, res) => {
  const reg = one('SELECT * FROM registrations WHERE reference = ?', req.params.ref);
  const ev = loadPublicEvent(req.params.slug);
  if (!reg || !ev || reg.event_id !== ev.id) return notFound(req, res);
  try {
    const p = initiatePayment(reg, req.body?.provider || 'CIB');
    res.redirect(303, p ? `/mock/gateway/${p.transaction_ref}` : `/e/${ev.slug}/inscription/${reg.reference}`);
  } catch (e) {
    res.redirect(303, `/e/${ev.slug}/inscription/${reg.reference}`);
  }
});

// IN-05 — page publique de vérification d'authenticité
const DOC_TYPES = {
  fr: { badge: 'Badge nominatif', certificate: 'Attestation de participation', receipt: 'Reçu de paiement', ack: 'Accusé de réception de soumission', proceedings: "Livre d'actes", report: 'Rapport final' },
  en: { badge: 'Name badge', certificate: 'Certificate of attendance', receipt: 'Payment receipt', ack: 'Submission acknowledgement', proceedings: 'Proceedings', report: 'Final report' },
};

r.get('/verify', (req, res) => {
  if (req.query.code) return res.redirect(`/verify/${encodeURIComponent(String(req.query.code).trim().toUpperCase())}`);
  const fr = req.lang === 'fr';
  res.send(page(req, {
    title: tr(req).verify,
    body: `<section class="wrap section narrow"><h1>${tr(req).verify}</h1>
    <p class="muted">${fr ? 'Saisissez le code imprimé sous le QR Code d’un reçu, d’un badge ou d’une attestation.' : 'Enter the code printed below the QR code of a receipt, badge or certificate.'}</p>
    <form method="get" action="/verify" class="form inline"><div class="field"><label for="code">${fr ? 'Code de vérification' : 'Verification code'}</label>
    <input id="code" name="code" required autocomplete="off" autocapitalize="characters" class="mono" placeholder="ex. K7M2Q9XW4P"></div><button class="btn" type="submit">${fr ? 'Vérifier' : 'Verify'}</button></form></section>`,
  }));
});

function renderVerify(req, code, checkin = null) {
  const v = verifyDocument(code);
  const fr = req.lang === 'fr';
  if (!v) {
    return page(req, { title: tr(req).verify, body: `<section class="wrap section narrow"><h1>${tr(req).verify}</h1>
      <div class="verdict bad"><strong>${fr ? 'Document non reconnu' : 'Unknown document'}</strong><p>${fr ? 'Aucun document délivré par la plateforme ne correspond au code' : 'No document issued by the platform matches code'} <span class="mono">${esc(code)}</span>.</p></div>
      <p><a href="/verify">← ${fr ? 'Nouvelle vérification' : 'New check'}</a></p></section>` });
  }
  const ev = v.event;
  const canCheck = v.type === 'badge' && req.user && ev && (req.user.role === 'ats' || req.user.role === 'admin' || canManageEvent(req.user, one('SELECT * FROM events WHERE id = ?', ev.id)));
  const rows = [
    [fr ? 'Type' : 'Type', DOC_TYPES[req.lang][v.type]],
    v.holder && [fr ? 'Titulaire' : 'Holder', v.holder],
    v.affiliation && [fr ? 'Établissement' : 'Institution', v.affiliation],
    v.category && [fr ? 'Catégorie' : 'Category', v.category],
    v.number && [fr ? 'Soumission' : 'Submission', `${v.number} — ${v.title}`],
    v.amount != null && [fr ? 'Montant' : 'Amount', money(v.amount)],
    v.transaction_ref && ['Transaction', v.transaction_ref],
    ev && [fr ? 'Manifestation' : 'Event', `${ev.title} (${fmtRange(ev.start_date, ev.end_date, req.lang)})`],
    v.type === 'badge' && [fr ? 'Paiement' : 'Payment', v.payment_status === 'paid' ? (fr ? 'Confirmé' : 'Confirmed') : (fr ? 'Non confirmé' : 'Not confirmed')],
    v.type === 'badge' && [fr ? 'Présence' : 'Attendance', v.present ? `${fr ? 'Pointé le' : 'Checked in'} ${fmtDateTime(v.checked_in_at)}` : (fr ? 'Non pointé' : 'Not checked in')],
    [fr ? 'Émis le' : 'Issued', fmtDateTime(v.issued_at)],
    [fr ? 'Code' : 'Code', v.code],
  ].filter(Boolean);
  const checkMsg = checkin ? (checkin.ok
    ? `<div class="notice ok">${checkin.already ? (fr ? 'Déjà pointé(e) — accès autorisé.' : 'Already checked in — access granted.') : (fr ? 'Présence enregistrée — accès autorisé.' : 'Attendance recorded — access granted.')}</div>`
    : `<div class="notice error">${esc(checkin.error)}</div>`) : '';
  return page(req, {
    title: tr(req).verify,
    body: `<section class="wrap section narrow"><h1>${tr(req).verify}</h1>
    ${checkMsg}
    <div class="verdict ${v.valid ? 'good' : 'bad'}"><strong>${v.valid ? (fr ? 'Document authentique et valide' : 'Authentic and valid document') : (fr ? 'Document authentique mais non valide' : 'Authentic but not valid')}</strong>
      <p>${v.valid ? (fr ? 'Ce document a été délivré par la plateforme R6 de l’université.' : 'This document was issued by the university R6 platform.') : (fr ? 'Le paiement ou la présence n’est pas confirmé.' : 'Payment or attendance is not confirmed.')}</p></div>
    <dl class="summary">${rows.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('')}</dl>
    ${canCheck && !v.present ? `<form method="post" action="/verify/${esc(v.code)}/checkin"><button class="btn btn-block" type="submit">${fr ? 'Pointer la présence (contrôle ATS)' : 'Check in (staff)'}</button></form>` : ''}
    <p><a href="/verify">← ${fr ? 'Nouvelle vérification' : 'New check'}</a></p></section>`,
  });
}

r.get('/verify/:code', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.send(renderVerify(req, req.params.code));
});

r.post('/verify/:code/checkin', (req, res) => {
  if (!req.user) return res.redirect(`/dashboard/login?next=${encodeURIComponent(`/verify/${req.params.code}`)}`);
  const out = checkIn(req.params.code, req.user);
  res.send(renderVerify(req, req.params.code, out));
});

export default r;
