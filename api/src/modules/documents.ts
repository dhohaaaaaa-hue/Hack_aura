import { Router } from 'express'
import { prisma } from '../db.js'
import { notFound } from '../lib/errors.js'
import { num } from '../lib/format.js'
import { route } from '../lib/http.js'
import { CATEGORY_LABELS } from './registrations.js'

/** Vérification publique de l'authenticité d'un document (reçu, badge, attestation) par son code / QR Code. */
export const documentsRouter = Router()

export const DOCUMENT_LABELS = { RECEIPT: 'Reçu de paiement', BADGE: 'Badge nominatif', CERTIFICATE: 'Attestation de participation' } as const

route(
  documentsRouter,
  { method: 'get', path: '/public/documents/:code', tag: 'Vérification', summary: 'Vérifie un document émis par la plateforme (données minimales, sans e-mail)', auth: false },
  async ({ params, res }) => {
    const code = params.code.trim().toUpperCase()
    const d = await prisma.document.findUnique({
      where: { verificationCode: code },
      include: { registration: { include: { transactions: { where: { status: 'SUCCEEDED' } } } }, event: { select: { title: true, startDate: true, endDate: true, location: true } } },
    })
    if (!d) throw notFound('Aucun document ne correspond à ce code.')
    res.setHeader('Cache-Control', 'no-store')
    const r = d.registration
    return {
      valid: true,
      code: d.verificationCode,
      kind: d.kind,
      kindLabel: DOCUMENT_LABELS[d.kind],
      issuedAt: d.createdAt,
      holder: `${r.firstName} ${r.lastName}`,
      institution: r.institution,
      category: CATEGORY_LABELS[r.category],
      event: { title: d.event.title, startDate: d.event.startDate, endDate: d.event.endDate, location: d.event.location },
      ...(d.kind === 'RECEIPT' ? { amount: num(r.amount), transaction: r.transactions[0]?.reference ?? null, paidAt: r.paidAt } : {}),
      ...(d.kind === 'CERTIFICATE' ? { attendedAt: r.checkedInAt } : {}),
    }
  },
)
