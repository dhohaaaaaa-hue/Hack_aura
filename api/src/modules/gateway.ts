import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { conflict, notFound, unprocessable } from '../lib/errors.js'
import { num } from '../lib/format.js'
import { route } from '../lib/http.js'
import { handleWebhook, PROVIDER_LABELS, signWebhook } from './registrations.js'

/**
 * Passerelle de paiement SIMULÉE (SATIM / CIB / Edahabia) — CDC : « paiement réel hors périmètre ».
 * Aucun service réel n'est appelé. Seules les cartes de test ci-dessous sont acceptées, ce qui
 * garantit qu'aucun vrai numéro de carte n'est traité ; rien d'autre que les 4 derniers chiffres
 * n'est transmis à la plateforme, par le webhook signé.
 */
export const gatewayRouter = Router()

export const TEST_CARDS = [
  { number: '4242 4242 4242 4242', outcome: 'success', label: 'Paiement accepté' },
  { number: '4000 0000 0000 0002', outcome: 'declined', label: 'Paiement refusé (solde insuffisant)' },
  { number: '4000 0000 0000 0119', outcome: 'timeout', label: 'La banque ne répond pas' },
] as const

const digits = (s: string) => s.replace(/\D/g, '')

async function loadTx(ref: string) {
  const tx = await prisma.transaction.findUnique({ where: { reference: ref }, include: { registration: { include: { event: { select: { title: true } } } } } })
  if (!tx) throw notFound('Transaction inconnue.')
  return tx
}

route(
  gatewayRouter,
  { method: 'get', path: '/gateway/transactions/:ref', tag: 'Passerelle simulée', summary: 'Page de paiement de la passerelle simulée : montant, commerçant, cartes de test', auth: false },
  async ({ params }) => {
    const tx = await loadTx(params.ref)
    return {
      reference: tx.reference,
      provider: tx.provider,
      providerLabel: PROVIDER_LABELS[tx.provider],
      amount: num(tx.amount),
      merchant: 'Université Badji Mokhtar – Annaba',
      description: `Inscription ${tx.registration.reference} — ${tx.registration.event.title}`,
      status: tx.status,
      failureReason: tx.failureReason,
      returnUrl: `/inscription/${tx.registrationId}`,
      testCards: TEST_CARDS,
    }
  },
)

async function deliver(payload: { transaction: string; status: 'SUCCEEDED' | 'FAILED'; reason?: string; cardLast4?: string }) {
  const raw = JSON.stringify({ ...payload, occurredAt: new Date().toISOString() })
  return handleWebhook(raw, signWebhook(raw))
}

const payBody = z
  .object({
    cardNumber: z.string().max(30),
    expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Format MM/AA.'),
    cvv: z.string().regex(/^\d{3}$/, '3 chiffres.'),
    holder: z.string().trim().min(2).max(80),
  })
  .openapi('GatewayCardInput')

route(
  gatewayRouter,
  {
    method: 'post',
    path: '/gateway/transactions/:ref/pay',
    tag: 'Passerelle simulée',
    summary: 'Soumet une carte de test ; la passerelle notifie la plateforme par webhook signé',
    description: 'Cartes : 4242… succès, 4000…0002 refus, 4000…0119 pas de réponse (la transaction reste en attente). Les autres numéros sont refusés.',
    auth: false,
    body: payBody,
  },
  async ({ params, body }) => {
    const tx = await loadTx(params.ref)
    if (tx.status !== 'PENDING') throw conflict('Cette transaction est déjà terminée.')
    const [mm, yy] = body.expiry.split('/').map(Number)
    if (new Date(Date.UTC(2000 + yy, mm, 1)) <= new Date()) throw unprocessable('Carte expirée.')
    const card = TEST_CARDS.find((c) => digits(c.number) === digits(body.cardNumber))
    if (!card) throw unprocessable('Passerelle de démonstration : utilisez une des cartes de test affichées. Ne saisissez jamais une vraie carte.')
    const last4 = digits(body.cardNumber).slice(-4)
    if (card.outcome === 'timeout') return { status: 'PENDING', message: 'La banque n’a pas répondu. Votre inscription reste en attente de paiement ; vous pouvez réessayer.', returnUrl: `/inscription/${tx.registrationId}` }
    const out = await deliver(card.outcome === 'success' ? { transaction: tx.reference, status: 'SUCCEEDED', cardLast4: last4 } : { transaction: tx.reference, status: 'FAILED', reason: 'Paiement refusé par la banque (solde insuffisant)', cardLast4: last4 })
    return { status: out.status, returnUrl: `/inscription/${tx.registrationId}` }
  },
)

route(
  gatewayRouter,
  { method: 'post', path: '/gateway/transactions/:ref/cancel', tag: 'Passerelle simulée', summary: 'Le client abandonne le paiement (webhook d’échec)', auth: false },
  async ({ params }) => {
    const tx = await loadTx(params.ref)
    if (tx.status !== 'PENDING') throw conflict('Cette transaction est déjà terminée.')
    await deliver({ transaction: tx.reference, status: 'FAILED', reason: 'Paiement annulé par le client' })
    return { status: 'FAILED', returnUrl: `/inscription/${tx.registrationId}` }
  },
)
