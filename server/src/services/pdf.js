// Génération des documents PDF (reçu, badge, attestation, accusé, rapport, actes)
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { config } from '../config.js';

const INK = '#16233a';
const MUTED = '#5b6578';
const LINE = '#d7dce4';
const ACCENT = '#1f4e79';

export const CATEGORY_LABELS = { presenter: 'Présentateur', listener: 'Auditeur', student: 'Étudiant' };
export const EVENT_TYPES = {
  conf_nat: 'Conférence nationale', conf_int: 'Conférence internationale',
  journee: "Journée d'étude", workshop: 'Workshop', seminaire: 'Séminaire',
};

export const fmtDate = (d) => (d ? new Date(d.replace(' ', 'T')).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d.replace(' ', 'T') + (d.includes('Z') ? '' : 'Z')).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' }) : '—');
export const fmtMoney = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ')} DA`;
export const verifyUrl = (code) => `${config.baseUrl}/verify/${code}`;

function toBuffer(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

const qrPng = (code) => QRCode.toBuffer(verifyUrl(code), { margin: 1, width: 300, errorCorrectionLevel: 'M' });

function letterhead(doc, subtitle) {
  const { width } = doc.page;
  doc.rect(0, 0, width, 6).fill(ACCENT);
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(config.university.toUpperCase(), 50, 30);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Plateforme R6 — Manifestations scientifiques', 50, 44);
  if (subtitle) doc.text(subtitle, 50, 30, { width: width - 100, align: 'right' });
  doc.moveTo(50, 64).lineTo(width - 50, 64).lineWidth(0.5).strokeColor(LINE).stroke();
  doc.y = 90;
}

function kv(doc, rows, x = 50, w = 495) {
  for (const [k, v] of rows) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(k, x, y, { width: 160 });
    doc.font('Helvetica-Bold').fillColor(INK).text(String(v ?? '—'), x + 170, y, { width: w - 170 });
    doc.moveDown(0.5);
  }
}

function verifyFooter(doc, code, png, label = 'Vérifier ce document') {
  const y = doc.page.height - 150;
  doc.moveTo(50, y - 12).lineTo(doc.page.width - 50, y - 12).lineWidth(0.5).strokeColor(LINE).stroke();
  doc.image(png, 50, y, { width: 90 });
  doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(label, 155, y + 10);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text(`Code de vérification : ${code}`, 155, y + 28)
    .text(verifyUrl(code), 155, y + 42, { link: verifyUrl(code) })
    .text("Scannez le QR Code ou saisissez le code sur la page publique de vérification.", 155, y + 56, { width: 330 });
}

/** IN-03 — Reçu électronique */
export async function receiptPdf({ reg, ev, payment, code }) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Reçu ${payment.transaction_ref}` } });
  letterhead(doc, `Reçu n° ${reg.reference}`);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text('Reçu de paiement');
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text("Droits d'inscription à une manifestation scientifique").moveDown(1.5);
  kv(doc, [
    ['Manifestation', ev.title],
    ['Participant', `${reg.first_name} ${reg.last_name}`],
    ['E-mail', reg.email],
    ['Catégorie', CATEGORY_LABELS[reg.category]],
    ["Référence d'inscription", reg.reference],
    ['Référence de transaction', payment.transaction_ref],
    ['Moyen de paiement', `${payment.provider} (passerelle simulée)`],
    ['Date du paiement', fmtDateTime(payment.completed_at)],
  ]);
  doc.moveDown(1);
  const y = doc.y;
  doc.rect(50, y, 495, 44).fillAndStroke('#f3f5f8', LINE);
  doc.fillColor(MUTED).font('Helvetica').fontSize(10).text('Montant réglé', 66, y + 16);
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(16).text(fmtMoney(payment.amount), 66, y + 12, { width: 463, align: 'right' });
  verifyFooter(doc, code, await qrPng(code), 'Authenticité du reçu');
  return toBuffer(doc);
}

/** IN-04 — Badge nominatif */
export async function badgePdf({ reg, ev, code }) {
  const doc = new PDFDocument({ size: 'A6', margin: 0, info: { Title: `Badge ${reg.first_name} ${reg.last_name}` } });
  const W = doc.page.width; const H = doc.page.height;
  doc.rect(0, 0, W, 70).fill(ACCENT);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text(ev.title, 18, 16, { width: W - 36, height: 34, ellipsis: true });
  doc.font('Helvetica').fontSize(8).text(`${fmtDate(ev.start_date)} — ${ev.venue ?? ''}`, 18, 50, { width: W - 36 });
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(`${reg.first_name}`, 18, 92, { width: W - 36, align: 'center' });
  doc.fontSize(20).text(reg.last_name.toUpperCase(), { width: W - 36, align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(reg.affiliation || '', { width: W - 36, align: 'center' });
  const png = await qrPng(code);
  doc.image(png, (W - 120) / 2, 190, { width: 120 });
  doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(code, 18, 314, { width: W - 36, align: 'center' });
  doc.rect(0, H - 56, W, 56).fill('#eef2f7');
  doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(14).text(CATEGORY_LABELS[reg.category].toUpperCase(), 0, H - 38, { width: W, align: 'center', characterSpacing: 2 });
  return toBuffer(doc);
}

/** IN-05 — Attestation de participation */
export async function certificatePdf({ reg, ev, code, organizer }) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 60, info: { Title: 'Attestation de participation' } });
  const W = doc.page.width; const H = doc.page.height;
  doc.rect(24, 24, W - 48, H - 48).lineWidth(1).strokeColor(ACCENT).stroke();
  doc.rect(30, 30, W - 60, H - 60).lineWidth(0.4).strokeColor(LINE).stroke();
  doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(10).text(config.university.toUpperCase(), 60, 64, { width: W - 120, align: 'center', characterSpacing: 1.5 });
  doc.fillColor(INK).font('Times-Bold').fontSize(32).text('Attestation de participation', 60, 110, { width: W - 120, align: 'center' });
  doc.font('Times-Roman').fontSize(14).fillColor(INK).moveDown(1.2)
    .text('Le comité d’organisation atteste que', { width: W - 120, align: 'center' });
  doc.font('Times-Bold').fontSize(24).moveDown(0.6).text(`${reg.first_name} ${reg.last_name.toUpperCase()}`, { width: W - 120, align: 'center' });
  doc.font('Times-Roman').fontSize(14).moveDown(0.6)
    .text(`a participé en qualité de ${CATEGORY_LABELS[reg.category].toLowerCase()} à la manifestation`, { width: W - 120, align: 'center' });
  doc.font('Times-Bold').fontSize(16).moveDown(0.4).text(`« ${ev.title} »`, { width: W - 120, align: 'center' });
  doc.font('Times-Roman').fontSize(13).moveDown(0.4)
    .text(`${EVENT_TYPES[ev.type]} tenue du ${fmtDate(ev.start_date)} au ${fmtDate(ev.end_date)} — ${ev.venue ?? ''}`, { width: W - 120, align: 'center' });
  const png = await qrPng(code);
  doc.image(png, 70, H - 170, { width: 90 });
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text(`Code : ${code}`, 170, H - 140).text(verifyUrl(code), 170, H - 126);
  doc.font('Helvetica').fontSize(10).fillColor(INK)
    .text("L'organisateur", W - 300, H - 160, { width: 220, align: 'center' })
    .font('Helvetica-Bold').text(organizer, W - 300, H - 140, { width: 220, align: 'center' })
    .font('Helvetica').fontSize(8).fillColor(MUTED).text(`Délivrée le ${fmtDate(new Date().toISOString())}`, W - 300, H - 120, { width: 220, align: 'center' });
  return toBuffer(doc);
}

/** CO-02 — Accusé de réception de soumission */
export async function ackPdf({ sub, ev, authors, code }) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Accusé ${sub.number}` } });
  letterhead(doc, `Soumission ${sub.number}`);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text('Accusé de réception').moveDown(0.3);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text('Appel à communications').moveDown(1.5);
  kv(doc, [
    ['Manifestation', ev.title],
    ['Numéro de soumission', sub.number],
    ['Titre', sub.title],
    ['Auteurs', authors.map((a) => `${a.full_name} (${a.affiliation})`).join(' ; ')],
    ['Version', sub.version],
    ['Reçue le', fmtDateTime(sub.created_at)],
  ]);
  doc.moveDown(1).font('Helvetica').fontSize(10).fillColor(INK)
    .text("Votre soumission sera évaluée en double aveugle par le comité scientifique. Vous serez notifié de la décision accompagnée d'un rapport d'évaluation anonymisé.", { width: 495 });
  verifyFooter(doc, code, await qrPng(code));
  return toBuffer(doc);
}

/** CO-07 — Rapport d'évaluation anonymisé (aucun nom d'évaluateur) */
export async function decisionReportPdf({ sub, ev, reviews, criteria, decisionLabel }) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Rapport ${sub.number}` } });
  letterhead(doc, `Soumission ${sub.number}`);
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text("Rapport d'évaluation").moveDown(0.3);
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(ev.title).moveDown(1.2);
  kv(doc, [['Titre', sub.title], ['Décision', decisionLabel], ['Date', fmtDateTime(sub.decision_at)]]);
  for (const r of reviews) {
    doc.moveDown(0.8);
    doc.font('Helvetica-Bold').fontSize(12).fillColor(ACCENT).text(r.anon_label);
    doc.moveDown(0.3);
    const scores = JSON.parse(r.scores || '{}');
    for (const c of criteria) {
      doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(`${c.label} (×${c.weight})`, 50, doc.y, { continued: true })
        .fillColor(INK).text(`  ${scores[c.key] ?? '—'} / 20`);
    }
    doc.font('Helvetica-Bold').fillColor(INK).text(`Note globale : ${r.overall ?? '—'} / 20`).moveDown(0.3);
    doc.font('Helvetica').fillColor(INK).text(r.comment_authors || 'Aucun commentaire.', { width: 495 });
  }
  return toBuffer(doc);
}

/** PO-01 — Livre d'actes avec sommaire */
export async function proceedingsPdf({ ev, papers }) {
  const doc = new PDFDocument({ size: 'A4', margin: 60, bufferPages: true, info: { Title: `Actes — ${ev.title}` } });
  doc.rect(0, 0, doc.page.width, doc.page.height).fill('#f6f7f9');
  doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(10).text(config.university.toUpperCase(), 60, 120, { characterSpacing: 1.5 });
  doc.fillColor(INK).font('Times-Bold').fontSize(30).text('Actes', 60, 200);
  doc.font('Times-Roman').fontSize(20).text(ev.title, { width: 470 });
  doc.font('Helvetica').fontSize(11).fillColor(MUTED).moveDown().text(`${EVENT_TYPES[ev.type]} — ${fmtDate(ev.start_date)}, ${ev.venue ?? ''}`);
  doc.addPage();
  doc.fillColor(INK).font('Times-Bold').fontSize(20).text('Sommaire').moveDown();
  const tocPage = doc.bufferedPageRange().count - 1;
  const tocY = doc.y;
  const starts = [];
  for (const p of papers) {
    doc.addPage();
    starts.push(doc.bufferedPageRange().count);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`${p.number}${p.theme ? ' — ' + p.theme : ''}`);
    doc.moveDown(0.4).font('Times-Bold').fontSize(16).fillColor(INK).text(p.title, { width: 475 });
    doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor(INK).text(p.authors, { width: 475 });
    doc.moveDown(1).font('Helvetica-Bold').fontSize(10).text('Résumé');
    doc.font('Times-Roman').fontSize(11).text(p.abstract, { width: 475, align: 'justify' });
    doc.moveDown(0.6).font('Helvetica-Oblique').fontSize(9).fillColor(MUTED).text(`Mots-clés : ${p.keywords}`);
  }
  doc.switchToPage(tocPage);
  doc.y = tocY;
  papers.forEach((p, i) => {
    const y = doc.y;
    doc.font('Times-Roman').fontSize(11).fillColor(INK).text(`${i + 1}. ${p.title}`, 60, y, { width: 400 });
    const after = doc.y;
    doc.text(String(starts[i]), 470, y, { width: 60, align: 'right' });
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(p.authors, 72, after, { width: 390 });
    doc.moveDown(0.6);
  });
  const range = doc.bufferedPageRange();
  for (let i = 1; i < range.count; i++) {
    doc.switchToPage(i);
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(String(i + 1), 0, doc.page.height - 40, { width: doc.page.width, align: 'center' });
  }
  return toBuffer(doc);
}

/** PO-04 — Rapport final (bilan participatif, financier, scientifique) */
export async function finalReportPdf({ ev, stats }) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Rapport final — ${ev.title}` } });
  letterhead(doc, 'Rapport final');
  doc.font('Helvetica-Bold').fontSize(20).fillColor(INK).text('Rapport final').moveDown(0.3);
  doc.font('Helvetica').fontSize(11).fillColor(MUTED).text(ev.title).moveDown(1.2);
  const section = (t) => { doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(ACCENT).text(t).moveDown(0.4); };
  section('Bilan participatif');
  kv(doc, [
    ['Inscrits', stats.registered], ['Inscriptions payées', stats.paid], ['Présents', stats.present],
    ['Taux de présence', `${stats.presenceRate} %`],
    ...Object.entries(stats.byCategory).map(([k, v]) => [`— ${CATEGORY_LABELS[k]}`, v]),
  ]);
  section('Bilan financier');
  kv(doc, [
    ['Budget prévisionnel', fmtMoney(ev.budget_requested)], ['Budget alloué', fmtMoney(ev.budget_allocated)],
    ['Code budgétaire', ev.budget_code], ["Recettes d'inscription", fmtMoney(stats.revenue)],
  ]);
  section('Bilan scientifique');
  kv(doc, [
    ['Soumissions reçues', stats.submissions], ['Communications acceptées', stats.accepted],
    ["Taux d'acceptation", `${stats.acceptanceRate} %`], ['Évaluations réalisées', stats.reviewsDone],
    ['Note moyenne', stats.avgScore ? `${stats.avgScore} / 20` : '—'],
  ]);
  return toBuffer(doc);
}
