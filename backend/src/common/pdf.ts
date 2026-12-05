/**
 * Génération et traitement des PDF.
 *  - pdfkit : reçus, badges, attestations, rapports d'évaluation, actes, rapport final.
 *  - pdf-lib : anonymisation des manuscrits (suppression des métadonnées) pour le double aveugle.
 * Les QR codes encodent uniquement une URL de vérification ou un jeton aléatoire, jamais de donnée personnelle.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'
import { PDFDocument as LibPDF, PDFName, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import { config } from '../config.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.resolve(here, '../../assets')
const FONT = path.join(ASSETS, 'fonts/DejaVuSans.ttf')
const FONT_BOLD = path.join(ASSETS, 'fonts/DejaVuSans-Bold.ttf')
const LOGO = path.join(ASSETS, 'logo-ubma.png')

const GREEN = '#006633'
const RED = '#d62828'
const NAVY = '#14213d'
const MUTED = '#5b6578'
const LINE = '#d7dce4'
const UNIVERSITY = 'Université Badji Mokhtar – Annaba'

export const verifyUrl = (code: string) => `${config.publicUrl}/verification?code=${encodeURIComponent(code)}`

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Algiers' }) : '—'
export const fmtDateTime = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' }) : '—'
export const fmtMoney = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n).replace(/\u202f|\u00a0/g, ' ')} DA`
export const fmtRange = (a: Date, b: Date) => (a.getTime() === b.getTime() ? fmtDate(a) : `du ${fmtDate(a)} au ${fmtDate(b)}`)

type Doc = PDFKit.PDFDocument

function create(opts: PDFKit.PDFDocumentOptions = {}): Doc {
  const doc = new PDFDocument({ size: 'A4', margin: 50, ...opts, info: { Producer: 'Plateforme R6', Creator: 'Plateforme R6', ...(opts.info ?? {}) } })
  doc.registerFont('regular', FONT)
  doc.registerFont('bold', FONT_BOLD)
  doc.font('regular')
  return doc
}

function toBuffer(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    doc.end()
  })
}

export const qrPng = (text: string, width = 320) => QRCode.toBuffer(text, { margin: 1, width, errorCorrectionLevel: 'M' })

function letterhead(doc: Doc, right?: string) {
  const { width } = doc.page
  doc.rect(0, 0, width, 6).fill(GREEN)
  doc.rect(0, 6, width, 2).fill(RED)
  try {
    doc.image(LOGO, 50, 22, { height: 36 })
  } catch {
    /* logo optionnel */
  }
  doc.fillColor(NAVY).font('bold').fontSize(10).text(UNIVERSITY.toUpperCase(), 100, 26)
  doc.font('regular').fontSize(8.5).fillColor(MUTED).text('Plateforme R6 — Manifestations scientifiques', 100, 40)
  if (right) doc.text(right, 300, 26, { width: width - 350, align: 'right' })
  doc.moveTo(50, 70).lineTo(width - 50, 70).lineWidth(0.5).strokeColor(LINE).stroke()
  doc.x = 50
  doc.y = 92
}

function kv(doc: Doc, rows: Array<[string, string | number | null | undefined]>, x = 50, w = 495) {
  for (const [k, v] of rows) {
    const y = doc.y
    doc.font('regular').fontSize(10).fillColor(MUTED).text(k, x, y, { width: 165 })
    doc.font('bold').fillColor(NAVY).text(String(v ?? '—'), x + 170, y, { width: w - 170 })
    doc.moveDown(0.45)
  }
  doc.x = x
}

async function verifyFooter(doc: Doc, code: string, label: string) {
  const png = await qrPng(verifyUrl(code))
  const y = doc.page.height - 150
  doc.moveTo(50, y - 12).lineTo(doc.page.width - 50, y - 12).lineWidth(0.5).strokeColor(LINE).stroke()
  doc.image(png, 50, y, { width: 88 })
  doc.font('bold').fontSize(10).fillColor(NAVY).text(label, 152, y + 8)
  doc
    .font('regular')
    .fontSize(9)
    .fillColor(MUTED)
    .text(`Code de vérification : ${code}`, 152, y + 26)
    .text(verifyUrl(code), 152, y + 40, { link: verifyUrl(code), width: 390 })
}

// ─────────────────────────── M4 — Reçu ───────────────────────────

export async function receiptPdf(d: {
  participant: string
  email: string
  event: string
  eventDates: string
  category: string
  registrationRef: string
  transactionRef: string
  method: string
  amount: number
  /** « 1 500 DA (−200) » : tarif négocié et écart signé par rapport au tarif de base. */
  price: string
  paidAt: Date
  code: string
}) {
  const doc = create({ info: { Title: `Reçu ${d.transactionRef}` } })
  letterhead(doc, `Reçu n° ${d.registrationRef}`)
  doc.font('bold').fontSize(20).fillColor(NAVY).text('Reçu de paiement')
  doc.font('regular').fontSize(10).fillColor(MUTED).text('Droits d’inscription à une manifestation scientifique').moveDown(1.2)
  kv(doc, [
    ['Participant', d.participant],
    ['E-mail', d.email],
    ['Manifestation', d.event],
    ['Dates', d.eventDates],
    ['Catégorie', d.category],
    ['Tarif', d.price],
    ['Référence d’inscription', d.registrationRef],
    ['Référence de transaction', d.transactionRef],
    ['Moyen de paiement', d.method],
    ['Date du paiement', fmtDateTime(d.paidAt)],
  ])
  doc.moveDown(1)
  const y = doc.y
  doc.roundedRect(50, y, 495, 48, 6).fillAndStroke('#f3f7f5', LINE)
  doc.fillColor(MUTED).font('regular').fontSize(10).text('Montant réglé', 66, y + 18)
  doc.fillColor(GREEN).font('bold').fontSize(17).text(fmtMoney(d.amount), 66, y + 14, { width: 463, align: 'right' })
  doc.moveDown(3)
  doc
    .font('regular')
    .fontSize(8.5)
    .fillColor(MUTED)
    .text(
      'Paiement simulé : aucune transaction bancaire réelle.',
      50,
      doc.y,
      { width: 495 },
    )
  await verifyFooter(doc, d.code, 'Authenticité du reçu')
  return toBuffer(doc)
}

// ─────────────────────────── M5 — Badge ───────────────────────────

export async function badgePdf(d: { participant: string; institution: string; event: string; eventDates: string; location: string; category: string; badgeNumber: string; qrToken: string; priceLine: string }) {
  // Format A6 paysage (porte-badge standard)
  const doc = create({ size: [420, 298], margin: 0, info: { Title: `Badge ${d.badgeNumber}` } })
  const W = 420
  const H = 298
  doc.rect(0, 0, W, 54).fill(GREEN)
  doc.rect(0, 54, W, 3).fill(RED)
  try {
    doc.image(LOGO, 14, 9, { height: 36 })
  } catch {
    /* optionnel */
  }
  doc.fillColor('#ffffff').font('bold').fontSize(10.5).text(d.event, 62, 11, { width: W - 76, height: 28, ellipsis: true })
  doc.font('regular').fontSize(8).text(`${d.eventDates} · ${d.location}`, 62, 38, { width: W - 76, height: 12, ellipsis: true })

  const qr = await qrPng(`R6B:${d.qrToken}`, 360)
  doc.image(qr, W - 150, 76, { width: 132 })
  doc.fillColor(NAVY).font('bold').fontSize(20).text(d.participant, 20, 84, { width: W - 185, height: 50, ellipsis: true })
  doc.font('regular').fontSize(10).fillColor(MUTED).text(d.institution, 20, Math.min(doc.y + 4, 140), { width: W - 185, height: 36, ellipsis: true })
  const catY = 180
  doc.roundedRect(20, catY, 150, 26, 13).fill(categoryColor(d.category))
  doc.fillColor('#ffffff').font('bold').fontSize(11).text(d.category.toUpperCase(), 20, catY + 7, { width: 150, align: 'center' })
  doc.fillColor(NAVY).font('bold').fontSize(10).text(d.priceLine, 20, 214, { width: 220 })
  doc.fillColor(MUTED).font('regular').fontSize(8).text('N° d’identification', 20, 238)
  doc.fillColor(NAVY).font('bold').fontSize(12).text(d.badgeNumber, 20, 250)
  doc.rect(0, H - 14, W, 14).fill(NAVY)
  doc.fillColor('#ffffff').fontSize(7).text(UNIVERSITY, 0, H - 11, { width: W, align: 'center' })
  return toBuffer(doc)
}

function categoryColor(label: string) {
  const l = label.toLowerCase()
  if (l.startsWith('commun')) return GREEN
  if (l.startsWith('étud') || l.startsWith('etud')) return '#1f6fb2'
  if (l.startsWith('pers')) return '#7a4fb5'
  return NAVY
}

// ─────────────────────────── M5 — Attestation ───────────────────────────

export async function certificatePdf(d: { participant: string; institution: string; event: string; eventType: string; eventDates: string; location: string; category: string; days: number; code: string; issuedAt: Date; organizer?: string }) {
  const doc = create({ size: 'A4', layout: 'landscape', margin: 0, info: { Title: `Attestation ${d.code}` } })
  const W = doc.page.width
  const H = doc.page.height
  doc.rect(20, 20, W - 40, H - 40).lineWidth(2).strokeColor(GREEN).stroke()
  doc.rect(28, 28, W - 56, H - 56).lineWidth(0.6).strokeColor(RED).stroke()
  try {
    doc.image(LOGO, W / 2 - 32, 48, { height: 64 })
  } catch {
    /* optionnel */
  }
  doc.fillColor(NAVY).font('bold').fontSize(12).text(UNIVERSITY.toUpperCase(), 0, 120, { width: W, align: 'center' })
  doc.font('bold').fontSize(32).fillColor(GREEN).text('ATTESTATION DE PARTICIPATION', 0, 160, { width: W, align: 'center' })
  doc.font('regular').fontSize(13).fillColor(MUTED).text('Il est attesté que', 0, 215, { width: W, align: 'center' })
  doc.font('bold').fontSize(26).fillColor(NAVY).text(d.participant, 0, 240, { width: W, align: 'center' })
  doc.font('regular').fontSize(12).fillColor(MUTED).text(d.institution, 0, 276, { width: W, align: 'center' })
  doc
    .font('regular')
    .fontSize(13)
    .fillColor(NAVY)
    .text(`a participé en qualité de ${d.category.toLowerCase()} à la ${d.eventType.toLowerCase()}`, 90, 312, { width: W - 180, align: 'center' })
  doc.font('bold').fontSize(15).text(`« ${d.event} »`, 90, 334, { width: W - 180, align: 'center' })
  doc
    .font('regular')
    .fontSize(12)
    .fillColor(MUTED)
    .text(`organisée${d.organizer ? ` par ${d.organizer}` : ''} ${d.eventDates}, ${d.location} — présence enregistrée : ${d.days} jour(s).`, 90, doc.y + 8, { width: W - 180, align: 'center' })

  const png = await qrPng(verifyUrl(d.code))
  doc.image(png, 60, H - 150, { width: 90 })
  doc.font('bold').fontSize(9).fillColor(NAVY).text('Vérification d’authenticité', 160, H - 140)
  doc.font('regular').fontSize(8.5).fillColor(MUTED).text(`Code : ${d.code}`, 160, H - 125).text(verifyUrl(d.code), 160, H - 112, { width: 300, link: verifyUrl(d.code) })
  doc.font('regular').fontSize(10).fillColor(NAVY).text(`Fait à Annaba, le ${fmtDate(d.issuedAt)}`, W - 330, H - 140, { width: 270, align: 'right' })
  doc.font('bold').text('Le Président du comité d’organisation', W - 330, H - 120, { width: 270, align: 'right' })
  return toBuffer(doc)
}

// ─────────────────────────── M3 — Rapport d'évaluation anonymisé ───────────────────────────

export async function evaluationReportPdf(d: {
  number: string
  title: string
  event: string
  decision: string
  decisionComment?: string | null
  decidedAt: Date
  criteria: Array<{ key: string; label: string; weight: number; maxScore: number }>
  reviews: Array<{ label: string; scores: Record<string, number>; overall: number; recommendation: string; general: string; comments: string }>
  code: string
}) {
  const doc = create({ info: { Title: `Rapport d’évaluation ${d.number}` } })
  letterhead(doc, `Soumission ${d.number}`)
  doc.font('bold').fontSize(18).fillColor(NAVY).text('Rapport d’évaluation (anonymisé)')
  doc.font('regular').fontSize(9.5).fillColor(MUTED).text('Évaluation en double aveugle : l’identité des évaluateurs n’est pas communiquée.').moveDown(1)
  kv(doc, [
    ['Manifestation', d.event],
    ['Soumission', `${d.number} — ${d.title}`],
    ['Décision du comité', d.decision],
    ['Date de la décision', fmtDate(d.decidedAt)],
  ])
  if (d.decisionComment) {
    doc.moveDown(0.3).font('bold').fontSize(10).fillColor(NAVY).text('Message du président du comité')
    doc.font('regular').fontSize(10).fillColor('#222').text(d.decisionComment, { width: 495 })
  }
  for (const r of d.reviews) {
    if (doc.y > 640) doc.addPage()
    doc.moveDown(1)
    const y = doc.y
    doc.rect(50, y, 495, 22).fill('#eef4f1')
    doc.fillColor(GREEN).font('bold').fontSize(11).text(`${r.label} — note pondérée : ${r.overall.toFixed(2)} / 20`, 58, y + 6)
    doc.y = y + 30
    doc.x = 50
    for (const c of d.criteria) {
      doc.font('regular').fontSize(9.5).fillColor(MUTED).text(`${c.label} (${c.weight} %)`, 58, doc.y, { continued: true, width: 420 })
      doc.font('bold').fillColor(NAVY).text(`  ${r.scores[c.key] ?? '—'} / ${c.maxScore}`)
    }
    doc.font('regular').fontSize(9.5).fillColor(MUTED).text(`Recommandation : ${r.recommendation}`, 58)
    doc.moveDown(0.4).font('bold').fontSize(10).fillColor(NAVY).text('Appréciation générale', 58)
    doc.font('regular').fontSize(10).fillColor('#222').text(r.general || '—', 58, doc.y, { width: 480 })
    doc.moveDown(0.4).font('bold').fontSize(10).fillColor(NAVY).text('Commentaires aux auteurs', 58)
    doc.font('regular').fontSize(10).fillColor('#222').text(r.comments || '—', 58, doc.y, { width: 480 })
  }
  if (doc.y > 620) doc.addPage()
  await verifyFooter(doc, d.code, 'Authenticité du rapport')
  return toBuffer(doc)
}

// ─────────────────────────── M3 — Anonymisation des manuscrits ───────────────────────────

/**
 * Produit la copie servie aux évaluateurs : supprime les métadonnées (Info + XMP), les pièces jointes
 * embarquées et les informations d'application, puis ajoute un bandeau « copie anonymisée ».
 * Le contenu visible doit déjà être anonyme (consigne aux auteurs + case à cocher lors du dépôt).
 */
export async function anonymizePdf(input: Buffer, label: string): Promise<Buffer> {
  const pdf = await LibPDF.load(input, { updateMetadata: false, ignoreEncryption: false })
  pdf.setTitle(label, { showInWindowTitleBar: false })
  pdf.setAuthor('')
  pdf.setSubject('')
  pdf.setKeywords([])
  pdf.setCreator('Plateforme R6 — copie anonymisée')
  pdf.setProducer('Plateforme R6')
  pdf.setCreationDate(new Date(0))
  pdf.setModificationDate(new Date(0))
  const catalog = pdf.catalog
  for (const key of ['Metadata', 'PieceInfo', 'AcroForm', 'Names', 'OpenAction', 'AA']) catalog.delete(PDFName.of(key))
  // Remplace intégralement le dictionnaire Info (supprime les clés personnalisées éventuelles)
  const infoRef = pdf.context.trailerInfo.Info
  if (infoRef) {
    const info = pdf.context.lookup(infoRef)
    if (info && 'keys' in info) {
      const dict = info as unknown as { keys(): PDFName[]; delete(k: PDFName): void }
      const keep = ['Title', 'Creator', 'Producer', 'CreationDate', 'ModDate']
      for (const k of dict.keys()) if (!keep.includes(k.decodeText())) dict.delete(k)
    }
  }
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (const page of pdf.getPages()) {
    for (const key of ['PieceInfo', 'Metadata']) page.node.delete(PDFName.of(key))
    const { width, height } = page.getSize()
    page.drawRectangle({ x: 0, y: height - 14, width, height: 14, color: rgb(0, 0.4, 0.2), opacity: 0.85 })
    page.drawText(`${label} - copie anonymisee pour evaluation en double aveugle`, { x: 8, y: height - 10, size: 7, font, color: rgb(1, 1, 1) })
  }
  return Buffer.from(await pdf.save({ useObjectStreams: true }))
}

/** Lit les métadonnées d'un PDF (utilisé par les tests de confidentialité). */
export async function readPdfMetadata(input: Buffer) {
  const pdf = await LibPDF.load(input, { updateMetadata: false })
  return {
    title: pdf.getTitle(),
    author: pdf.getAuthor(),
    subject: pdf.getSubject(),
    keywords: pdf.getKeywords(),
    creator: pdf.getCreator(),
    producer: pdf.getProducer(),
    hasXmp: !!pdf.catalog.get(PDFName.of('Metadata')),
    pages: pdf.getPageCount(),
  }
}

// ─────────────────────────── M7 — Actes ───────────────────────────

export async function proceedingsPdf(d: {
  event: string
  eventDates: string
  location: string
  isbn?: string | null
  papers: Array<{ number: string; title: string; authors: string; affiliations: string; abstract: string; keywords: string[]; theme: string; doi?: string | null; manuscript?: Buffer }>
}) {
  // 1) Page de titre + table des matières + résumés (pdfkit)
  const doc = create({ info: { Title: `Actes — ${d.event}` } })
  letterhead(doc, 'Actes de la manifestation')
  doc.moveDown(4)
  doc.font('bold').fontSize(26).fillColor(GREEN).text('ACTES', { align: 'center' })
  doc.font('bold').fontSize(16).fillColor(NAVY).text(d.event, { align: 'center' })
  doc.moveDown(0.5).font('regular').fontSize(11).fillColor(MUTED).text(`${d.eventDates} — ${d.location}`, { align: 'center' })
  if (d.isbn) doc.moveDown(0.5).text(`ISBN ${d.isbn}`, { align: 'center' })
  doc.addPage()
  doc.font('bold').fontSize(16).fillColor(NAVY).text('Table des matières').moveDown(0.8)
  // Pagination : 1 page de titre, 1 page TdM, puis pour chaque article 1 page de résumé + manuscrit
  let page = 3
  const starts: number[] = []
  for (const p of d.papers) {
    starts.push(page)
    const manuscriptPages = p.manuscript ? (await LibPDF.load(p.manuscript)).getPageCount() : 0
    page += 1 + manuscriptPages
  }
  d.papers.forEach((p, i) => {
    doc.font('bold').fontSize(10).fillColor(NAVY).text(`${p.title}`, { width: 440, continued: false })
    doc.font('regular').fontSize(9).fillColor(MUTED).text(`${p.authors}${p.doi ? ` — DOI ${p.doi}` : ''}`, { width: 440 })
    doc.text(`p. ${starts[i]}`, 470, doc.y - 12, { width: 75, align: 'right' })
    doc.x = 50
    doc.moveDown(0.5)
  })
  for (const p of d.papers) {
    doc.addPage()
    doc.font('regular').fontSize(9).fillColor(MUTED).text(`${p.number} · ${p.theme}${p.doi ? ` · DOI ${p.doi}` : ''}`)
    doc.moveDown(0.5).font('bold').fontSize(15).fillColor(NAVY).text(p.title)
    doc.moveDown(0.3).font('regular').fontSize(10.5).fillColor('#222').text(p.authors)
    doc.font('regular').fontSize(9).fillColor(MUTED).text(p.affiliations)
    doc.moveDown(0.8).font('bold').fontSize(10).fillColor(NAVY).text('Résumé')
    doc.font('regular').fontSize(10).fillColor('#222').text(p.abstract, { align: 'justify' })
    doc.moveDown(0.5).font('bold').fontSize(9.5).fillColor(NAVY).text(`Mots-clés : `, { continued: true }).font('regular').text(p.keywords.join(', '))
  }
  const front = await toBuffer(doc)
  // 2) Insertion des manuscrits définitifs après chaque page de résumé (pdf-lib)
  const out = await LibPDF.create()
  const frontDoc = await LibPDF.load(front)
  const frontPages = await out.copyPages(frontDoc, frontDoc.getPageIndices())
  out.addPage(frontPages[0])
  out.addPage(frontPages[1])
  let idx = 2
  for (const p of d.papers) {
    out.addPage(frontPages[idx++])
    if (p.manuscript) {
      const m = await LibPDF.load(p.manuscript)
      for (const pg of await out.copyPages(m, m.getPageIndices())) out.addPage(pg)
    }
  }
  // Pages de TdM supplémentaires éventuelles
  while (idx < frontPages.length) out.addPage(frontPages[idx++])
  out.setTitle(`Actes — ${d.event}`)
  out.setProducer('Plateforme R6')
  return Buffer.from(await out.save())
}

// ─────────────────────────── M7 — Rapport final scientifique et financier ───────────────────────────

export async function finalReportPdf(d: {
  event: string
  eventDates: string
  location: string
  organizer: string
  budgetRequested: number
  budgetAllocated: number
  budgetCode: string
  revenue: number
  registrations: Record<string, { count: number; paid: number; present: number; amount: number }>
  submissions: { total: number; accepted: number; minor: number; rejected: number; pending: number; averageScore: number | null }
  themes: Array<{ name: string; submissions: number; accepted: number }>
  institutions: number
  code: string
}) {
  const doc = create({ info: { Title: `Rapport final — ${d.event}` } })
  letterhead(doc, 'Rapport final')
  doc.font('bold').fontSize(18).fillColor(NAVY).text('Rapport final scientifique et financier')
  doc.font('regular').fontSize(10).fillColor(MUTED).text(d.event).moveDown(1)
  kv(doc, [
    ['Dates et lieu', `${d.eventDates} — ${d.location}`],
    ['Organisateur', d.organizer],
    ['Code budgétaire', d.budgetCode],
  ])
  doc.moveDown(0.6).font('bold').fontSize(13).fillColor(GREEN).text('1. Bilan scientifique')
  kv(doc, [
    ['Communications reçues', d.submissions.total],
    ['Acceptées', d.submissions.accepted],
    ['Révisions mineures', d.submissions.minor],
    ['Refusées', d.submissions.rejected],
    ['En attente', d.submissions.pending],
    ['Taux d’acceptation', d.submissions.total ? `${Math.round((d.submissions.accepted / d.submissions.total) * 100)} %` : '—'],
    ['Note moyenne', d.submissions.averageScore != null ? `${d.submissions.averageScore.toFixed(2)} / 20` : '—'],
    ['Établissements représentés', d.institutions],
  ])
  doc.moveDown(0.3).font('bold').fontSize(10).fillColor(NAVY).text('Répartition par thématique')
  for (const t of d.themes) doc.font('regular').fontSize(9.5).fillColor('#222').text(`• ${t.name} : ${t.submissions} soumission(s), ${t.accepted} acceptée(s)`)
  doc.moveDown(0.8).font('bold').fontSize(13).fillColor(GREEN).text('2. Participation')
  for (const [cat, r] of Object.entries(d.registrations)) {
    doc.font('regular').fontSize(9.5).fillColor('#222').text(`• ${cat} : ${r.count} inscrit(s), ${r.paid} payé(s), ${r.present} présent(s) — ${fmtMoney(r.amount)}`)
  }
  doc.moveDown(0.8).font('bold').fontSize(13).fillColor(GREEN).text('3. Bilan financier')
  kv(doc, [
    ['Budget demandé', fmtMoney(d.budgetRequested)],
    ['Budget alloué (Rectorat)', fmtMoney(d.budgetAllocated)],
    ['Recettes d’inscription (simulées)', fmtMoney(d.revenue)],
    ['Solde (alloué + recettes)', fmtMoney(d.budgetAllocated + d.revenue)],
  ])
  await verifyFooter(doc, d.code, 'Authenticité du rapport')
  return toBuffer(doc)
}

// ─────────────────────────── M1 — Fiche de proposition ───────────────────────────

export interface ProposalPdfData {
  reference: string
  statusLabel: string
  title: string
  titleEn?: string | null
  type: string
  dates: string
  location: string
  isInternational: boolean
  organizer: string
  organizerMatricule: string
  organizerEmail?: string | null
  responsible: string
  structure: string
  faculty: string
  department?: string | null
  contactEmail?: string | null
  description: string
  objectives: string[]
  themes: string[]
  submissionDeadline?: Date | null
  registrationDeadline?: Date | null
  submittedAt?: Date | null
  budgetLines: Array<{ category: string; label: string; amount: number }>
  budgetTotal: number
  budgetAllocated?: number | null
  budgetCode?: string | null
  fees: Array<{ label: string; amount: number }>
  attachments: string[]
  history: Array<{ at: Date; actor: string; level: string; action: string; comment?: string | null }>
  generatedAt: Date
}

/** Fiche de proposition imprimable (mise en page administrative) : reflète la dernière version enregistrée. */
export async function proposalPdf(d: ProposalPdfData) {
  const doc = create({ info: { Title: `Proposition — ${d.title}` }, bufferPages: true, margins: { top: 50, left: 50, right: 50, bottom: 80 } })
  // Chaque nouvelle page (saut explicite ou automatique) reçoit l'en-tête de l'université.
  doc.on('pageAdded', () => letterhead(doc, `Proposition ${d.reference}`))
  const W = 495
  const bottom = () => doc.page.height - 80
  const ensure = (h: number) => {
    if (doc.y + h > bottom()) doc.addPage()
  }
  const section = (n: number, title: string) => {
    ensure(60)
    doc.moveDown(0.8)
    const y = doc.y
    doc.rect(50, y, W, 22).fill('#eef4f1')
    doc.rect(50, y, 3, 22).fill(GREEN)
    doc.fillColor(NAVY).font('bold').fontSize(11).text(`${n}. ${title}`, 62, y + 6)
    doc.x = 50
    doc.y = y + 32
  }

  letterhead(doc, `Proposition ${d.reference}`)
  doc.font('regular').fontSize(8.5).fillColor(MUTED).text('Vice-Rectorat chargé de la Post-Graduation et de la Recherche Scientifique', { align: 'center', width: W })
  doc.moveDown(0.6)
  doc.font('bold').fontSize(17).fillColor(NAVY).text('Fiche de proposition de manifestation scientifique', { align: 'center', width: W })
  doc.moveDown(0.3)
  doc.font('regular').fontSize(10).fillColor(MUTED).text(`État du dossier : ${d.statusLabel}${d.submittedAt ? ` · soumise le ${fmtDate(d.submittedAt)}` : ''}`, { align: 'center', width: W })

  section(1, 'Identification')
  kv(doc, [
    ['Intitulé', d.title],
    ...(d.titleEn ? ([['Intitulé (anglais)', d.titleEn]] as Array<[string, string]>) : []),
    ['Type', `${d.type}${d.isInternational ? ' (portée internationale)' : ''}`],
    ['Dates', d.dates],
    ['Lieu', d.location],
    ['Organisateur', `${d.organizer} — matricule ${d.organizerMatricule}`],
    ['Responsable scientifique', d.responsible],
    ['Structure organisatrice', d.structure],
    ['Faculté', d.faculty],
    ...(d.department ? ([['Département', d.department]] as Array<[string, string]>) : []),
    ['Contact', d.contactEmail ?? d.organizerEmail ?? '—'],
    ['Date limite des communications', d.submissionDeadline ? fmtDate(d.submissionDeadline) : '—'],
    ['Date limite d’inscription', d.registrationDeadline ? fmtDate(d.registrationDeadline) : '—'],
  ])

  section(2, 'Présentation et objectifs scientifiques')
  doc.font('regular').fontSize(10).fillColor(NAVY).text(d.description, { width: W, align: 'justify' })
  doc.moveDown(0.6)
  doc.font('bold').fontSize(10).text('Objectifs')
  for (const o of d.objectives) {
    ensure(16)
    doc.font('regular').fontSize(10).text(`•  ${o}`, 60, doc.y, { width: W - 10 })
  }
  doc.moveDown(0.4)
  doc.font('bold').fontSize(10).text('Thématiques', 50)
  doc.font('regular').text(d.themes.join(' · '), 50, doc.y, { width: W })

  section(3, 'Budget prévisionnel détaillé')
  const cols = [50, 200, 435]
  const row = (cells: string[], bold = false, fill?: string) => {
    ensure(22)
    const y = doc.y
    const h = Math.max(18, doc.font(bold ? 'bold' : 'regular').fontSize(9.5).heightOfString(cells[1], { width: 228 }) + 8)
    if (fill) doc.rect(50, y, W, h).fill(fill)
    doc.fillColor(NAVY).font(bold ? 'bold' : 'regular').fontSize(9.5)
    doc.text(cells[0], cols[0] + 6, y + 4, { width: 144 })
    doc.text(cells[1], cols[1] + 4, y + 4, { width: 228 })
    doc.text(cells[2], cols[2], y + 4, { width: 104, align: 'right' })
    doc.moveTo(50, y + h).lineTo(50 + W, y + h).lineWidth(0.4).strokeColor(LINE).stroke()
    doc.x = 50
    doc.y = y + h
  }
  row(['Poste', 'Libellé', 'Montant'], true, '#f3f5f8')
  if (d.budgetLines.length) for (const l of d.budgetLines) row([l.category, l.label, fmtMoney(l.amount)])
  else row(['Budget global', 'Montant global (budget non détaillé)', fmtMoney(d.budgetTotal)])
  row(['', 'Total demandé', fmtMoney(d.budgetTotal)], true, '#eef4f1')
  if (d.budgetAllocated != null || d.budgetCode) {
    doc.moveDown(0.5)
    kv(doc, [
      ['Budget alloué (Rectorat)', d.budgetAllocated != null ? fmtMoney(d.budgetAllocated) : '—'],
      ['Code budgétaire', d.budgetCode ?? '—'],
    ])
  }
  if (d.fees.length) {
    ensure(50)
    doc.moveDown(0.5)
    doc.font('bold').fontSize(10).fillColor(NAVY).text('Droits d’inscription prévus', 50)
    doc.font('regular').fontSize(9.5).text(d.fees.map((f) => `${f.label} : ${fmtMoney(f.amount)}`).join(' · '), 50, doc.y, { width: W })
  }

  section(4, 'Pièces jointes au dossier')
  if (!d.attachments.length) doc.font('regular').fontSize(10).fillColor(MUTED).text('Aucune pièce jointe.')
  for (const a of d.attachments) {
    ensure(16)
    doc.font('regular').fontSize(10).fillColor(NAVY).text(`•  ${a}`, 60, doc.y, { width: W - 10 })
  }

  section(5, 'Circuit de validation')
  if (!d.history.length) doc.font('regular').fontSize(10).fillColor(MUTED).text('Aucune action enregistrée.')
  for (const h of d.history) {
    ensure(34)
    doc.font('bold').fontSize(9.5).fillColor(NAVY).text(`${fmtDateTime(h.at)} — ${h.action} (${h.level})`, 50, doc.y, { width: W })
    doc.font('regular').fontSize(9).fillColor(MUTED).text(`${h.actor}${h.comment ? ` : ${h.comment}` : ''}`, 50, doc.y, { width: W })
    doc.moveDown(0.35)
  }

  // Visas
  ensure(120)
  doc.moveDown(1)
  const y = doc.y
  const boxes = ['L’organisateur', 'Le doyen de la faculté', 'Le Rectorat']
  boxes.forEach((label, i) => {
    const x = 50 + i * 168
    doc.roundedRect(x, y, 159, 90, 4).lineWidth(0.6).strokeColor(LINE).stroke()
    doc.font('bold').fontSize(9).fillColor(NAVY).text(label, x + 8, y + 8, { width: 143 })
    doc.font('regular').fontSize(8).fillColor(MUTED).text('Date, nom et signature', x + 8, y + 72, { width: 143 })
  })

  // Pied de page numéroté sur chaque page
  const range = doc.bufferedPageRange()
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i)
    doc.page.margins.bottom = 0 // écrire dans la marge sans déclencher de saut de page
    const fy = doc.page.height - 50
    doc.moveTo(50, fy - 8).lineTo(50 + W, fy - 8).lineWidth(0.4).strokeColor(LINE).stroke()
    doc
      .font('regular')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(`Document généré le ${fmtDateTime(d.generatedAt)} à partir des données enregistrées sur la plateforme.`, 50, fy, { width: 380, lineBreak: false })
      .text(`Page ${i + 1} / ${range.count}`, 445, fy, { width: 100, align: 'right', lineBreak: false })
  }
  return toBuffer(doc)
}

// ─────────────────────────── M1 — Avis du directeur de laboratoire ───────────────────────────

/** Avis officiel du directeur de laboratoire, établi par la plateforme à partir de l'avis saisi en ligne. */
export async function labAvisPdf(d: { event: string; eventDates: string; laboratory: string; organizer: string; director: string; opinion: string; comment?: string | null; issuedAt: Date }) {
  const doc = create({ info: { Title: `Avis du directeur de laboratoire — ${d.event}` } })
  letterhead(doc, fmtDate(d.issuedAt))
  doc.font('bold').fontSize(16).fillColor(GREEN).text('AVIS DU DIRECTEUR DE LABORATOIRE', { align: 'center' })
  doc.moveDown(1.2)
  kv(doc, [
    ['Manifestation', d.event],
    ['Dates', d.eventDates],
    ['Laboratoire', d.laboratory],
    ['Organisateur', d.organizer],
    ['Directeur du laboratoire', d.director],
    ['Avis', d.opinion],
  ])
  doc.moveDown(0.8)
  doc.font('bold').fontSize(11).fillColor(NAVY).text(d.comment ? 'Observations' : 'Observations : aucune.')
  if (d.comment) doc.moveDown(0.3).font('regular').fontSize(10.5).fillColor(NAVY).text(d.comment, { align: 'justify' })
  doc.moveDown(2)
  doc.font('regular').fontSize(10).fillColor(NAVY).text(`Fait à Annaba, le ${fmtDate(d.issuedAt)}`, { align: 'right' })
  doc.font('bold').text(d.director, { align: 'right' })
  doc.font('regular').fontSize(9).fillColor(MUTED).text('Avis déposé en ligne sur la plateforme par le directeur du laboratoire (compte authentifié).', { align: 'right' })
  return toBuffer(doc)
}
