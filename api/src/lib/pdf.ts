import { PDFDocument as LibPDF, PDFName } from 'pdf-lib'
import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'

/** Copie anonymisée d'un manuscrit : métadonnées (auteur, titre, sujet, mots-clés, XMP) supprimées. */
export async function anonymizePdf(input: Buffer) {
  const pdf = await LibPDF.load(input, { updateMetadata: false })
  pdf.setTitle('')
  pdf.setAuthor('')
  pdf.setSubject('')
  pdf.setKeywords([])
  pdf.setCreator('R6')
  pdf.setProducer('R6')
  pdf.catalog.delete(PDFName.of('Metadata'))
  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}

export async function pdfMetadata(input: Buffer) {
  const pdf = await LibPDF.load(input, { updateMetadata: false })
  return { title: pdf.getTitle() ?? '', author: pdf.getAuthor() ?? '', subject: pdf.getSubject() ?? '', keywords: pdf.getKeywords() ?? '' }
}

export const qrPng = (text: string) => QRCode.toBuffer(text, { margin: 1, width: 220, errorCorrectionLevel: 'M' })

/** Construit un PDF A4 avec pdfkit et renvoie le tampon. */
export function buildPdf(draw: (doc: PDFKit.PDFDocument) => void | Promise<void>, opts: PDFKit.PDFDocumentOptions = {}) {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, compress: false, info: { Producer: 'R6', Creator: 'R6 Manifestations scientifiques' }, ...opts })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    Promise.resolve(draw(doc))
      .then(() => doc.end())
      .catch(reject)
  })
}

export const BRAND = '#0b4b5c'

export function header(doc: PDFKit.PDFDocument, title: string, subtitle?: string) {
  doc.rect(0, 0, doc.page.width, 70).fill(BRAND)
  doc.fillColor('#ffffff').fontSize(16).font('Helvetica-Bold').text(title, 50, 22, { width: doc.page.width - 100 })
  if (subtitle) doc.fontSize(9).font('Helvetica').text(subtitle, 50, 44, { width: doc.page.width - 100 })
  doc.fillColor('#14212b').font('Helvetica').fontSize(11)
  doc.y = 95
}
