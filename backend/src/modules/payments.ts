/**
 * M4 — Passerelle de paiement SIMULÉE (SATIM / CIB / Edahabia).
 * Aucune intégration bancaire réelle : le résultat est déterminé par des cartes de test documentées.
 *
 * Garanties d'idempotence :
 *  - clé d'idempotence fournie par le client (unique en base) : rejouer la même requête renvoie la même transaction ;
 *  - verrou pessimiste (SELECT … FOR UPDATE) sur l'inscription pendant le traitement ;
 *  - table Payment avec registrationId UNIQUE : au plus un paiement validé par inscription ;
 *  - index unique partiel : au plus une transaction SUCCEEDED par inscription ;
 *  - reçu / badge : GeneratedDocument UNIQUE (kind, registrationId).
 */
import crypto from 'node:crypto'
import { audit } from '../common/audit.js'
import { randomCode, verificationCode } from '../common/codes.js'
import { conflict, notFound, unprocessable } from '../common/errors.js'
import { notify } from '../common/notify.js'
import { prisma } from '../common/prisma.js'
import { providerLabel } from '../common/serializers.js'
import { config } from '../config.js'
import type { PaymentProvider } from '../generated/prisma/client.js'

export type SimulatedOutcome = 'success' | 'failure' | 'pending'

/** Cartes de test (affichées sur la page de paiement). */
export const TEST_CARDS = {
  success: '4242 4242 4242 4242',
  failure: '4000 0000 0000 0002', // refus : fonds insuffisants
  pending: '4000 0000 0000 0119', // la passerelle ne répond pas (délai dépassé)
}

export function luhnValid(num: string) {
  const digits = num.replace(/\D/g, '')
  if (digits.length < 12 || digits.length > 19) return false
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

export function outcomeForCard(card: string): SimulatedOutcome {
  const d = card.replace(/\D/g, '')
  if (d.endsWith('0002')) return 'failure'
  if (d.endsWith('0119')) return 'pending'
  return 'success'
}

/** Motif fixe pour la carte de test …0002, afin que la démonstration soit reproductible. */
const FAILURE_REASON = 'Fonds insuffisants. Aucun montant n’a été débité.'

/** Crée (une seule fois) les documents d'une inscription ; l'existant est toujours réutilisé. */
export async function ensureDocuments(registrationId: string, eventId: string, kinds: Array<'RECEIPT' | 'BADGE' | 'CERTIFICATE'>, db = prisma) {
  for (const kind of kinds) {
    const prefix = { RECEIPT: 'REC', BADGE: 'BDG', CERTIFICATE: 'ATT' }[kind]
    // INSERT … ON CONFLICT DO NOTHING sur l'index unique (kind, registrationId) : deux requêtes simultanées
    // (double clic, nouvel essai de paiement, webhook rejoué) ne créent jamais un second document, ni une erreur.
    await db.generatedDocument.createMany({
      data: [{ kind, registrationId, eventId, verificationCode: verificationCode(prefix) }],
      skipDuplicates: true,
    })
  }
}

export interface PayInput {
  registrationId: string
  provider: PaymentProvider
  idempotencyKey: string
  cardNumber?: string
  simulate?: SimulatedOutcome
  actorId?: string | null
  ip?: string
}

/**
 * Initie une tentative de paiement puis traite la réponse (synchrone) de la passerelle simulée.
 * Retourne la transaction et l'état final de l'inscription.
 */
export async function pay(input: PayInput) {
  // 1) Rejeu : même clé d'idempotence → même résultat, aucune nouvelle transaction.
  const replay = await prisma.paymentTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
  if (replay) {
    if (replay.registrationId !== input.registrationId) throw conflict('Clé d’idempotence déjà utilisée pour une autre inscription.')
    return { transaction: replay, replayed: true }
  }
  let outcome: SimulatedOutcome
  let last4: string | undefined
  if (input.cardNumber) {
    if (!luhnValid(input.cardNumber)) throw unprocessable('Numéro de carte invalide (contrôle de Luhn).')
    outcome = outcomeForCard(input.cardNumber)
    last4 = input.cardNumber.replace(/\D/g, '').slice(-4)
  } else {
    outcome = input.simulate ?? 'success'
  }

  // 2) Création de la tentative (PENDING) sous verrou de l'inscription.
  const tx = await prisma.$transaction(async (db) => {
    const [reg] = await db.$queryRaw<Array<{ id: string; status: string; amount: string; eventId: string }>>`
      SELECT id, status, amount::text, "eventId" FROM "Registration" WHERE id = ${input.registrationId} FOR UPDATE`
    if (!reg) throw notFound('Inscription introuvable.')
    if (reg.status === 'CANCELLED') throw conflict('Cette inscription a été annulée.')
    const paid = await db.payment.findUnique({ where: { registrationId: reg.id }, include: { transaction: true } })
    if (paid) throw conflict('Cette inscription est déjà réglée : aucun nouveau débit n’a été effectué.', { transactionRef: paid.transaction.reference })
    if (Number(reg.amount) <= 0) throw conflict('Inscription gratuite : aucun paiement requis.')
    const created = await db.paymentTransaction.create({
      data: {
        registrationId: reg.id,
        reference: `TX-${new Date().getFullYear()}-${randomCode(10)}`,
        idempotencyKey: input.idempotencyKey,
        provider: input.provider,
        amount: reg.amount,
        cardLast4: last4,
      },
    })
    await audit({ actorId: input.actorId, action: 'payment.initiated', entity: 'registration', entityId: reg.id, metadata: { tx: created.reference, provider: input.provider }, ip: input.ip }, db)
    return created
  })

  if (config.paymentSimulationDelayMs) await new Promise((r) => setTimeout(r, config.paymentSimulationDelayMs))

  // 3) Réponse de la passerelle.
  const status = outcome === 'success' ? 'SUCCEEDED' : outcome === 'failure' ? 'FAILED' : 'TIMEOUT'
  const reason =
    outcome === 'failure'
      ? FAILURE_REASON
      : outcome === 'pending'
        ? 'La passerelle n’a pas répondu dans le délai imparti. Aucun montant n’a été débité.'
        : undefined
  const result = await settle(tx.reference, status, reason)
  return { transaction: result.transaction, replayed: false }
}

/**
 * Traitement (idempotent) du retour de la passerelle — utilisé par le flux synchrone et par le webhook.
 * Rejouer le même retour ne crée rien de plus.
 */
export async function settle(reference: string, status: 'SUCCEEDED' | 'FAILED' | 'TIMEOUT', reason?: string) {
  const out = await prisma.$transaction(async (db) => {
    const t = await db.paymentTransaction.findUnique({ where: { reference } })
    if (!t) throw notFound('Transaction inconnue.')
    await db.$queryRaw`SELECT id FROM "Registration" WHERE id = ${t.registrationId} FOR UPDATE`
    await db.paymentTransaction.update({ where: { id: t.id }, data: { webhookCount: { increment: 1 } } })
    if (t.status !== 'PENDING') return { transaction: t, changed: false, paid: false }
    if (status !== 'SUCCEEDED') {
      const upd = await db.paymentTransaction.update({ where: { id: t.id }, data: { status, failureReason: reason, completedAt: new Date() } })
      // L'inscription reste « en attente de paiement » : un nouvel essai est possible.
      await audit({ action: `payment.${status.toLowerCase()}`, entity: 'registration', entityId: t.registrationId, metadata: { tx: t.reference, reason: reason ?? null } }, db)
      return { transaction: upd, changed: true, paid: false }
    }
    const already = await db.payment.findUnique({ where: { registrationId: t.registrationId } })
    if (already) {
      // Course entre deux tentatives : la seconde est annulée (aucun double débit).
      const upd = await db.paymentTransaction.update({
        where: { id: t.id },
        data: { status: 'FAILED', failureReason: 'Inscription déjà réglée par une autre transaction — opération annulée, aucun débit.', completedAt: new Date() },
      })
      return { transaction: upd, changed: true, paid: false }
    }
    const upd = await db.paymentTransaction.update({ where: { id: t.id }, data: { status: 'SUCCEEDED', completedAt: new Date() } })
    await db.payment.create({ data: { registrationId: t.registrationId, transactionId: t.id, amount: t.amount, provider: t.provider } })
    const reg = await db.registration.update({ where: { id: t.registrationId }, data: { status: 'CONFIRMED', confirmedAt: new Date() } })
    await ensureDocuments(reg.id, reg.eventId, ['RECEIPT', 'BADGE'], db as typeof prisma)
    await audit({ action: 'payment.succeeded', entity: 'registration', entityId: reg.id, metadata: { tx: t.reference } }, db)
    return { transaction: upd, changed: true, paid: true }
  })

  const reg = await prisma.registration.findUniqueOrThrow({ where: { id: out.transaction.registrationId }, include: { event: true } })
  if (out.changed && out.paid) {
    await notify({
      userId: reg.userId,
      email: reg.email,
      type: 'payment.confirmed',
      title: `Paiement confirmé — ${reg.event.title}`,
      body: `Bonjour ${reg.firstName}, votre paiement de ${Number(reg.amount)} DA a été reçu (transaction ${out.transaction.reference}, ${providerLabel[out.transaction.provider]}). Votre reçu et votre badge nominatif sont disponibles.`,
      href: reg.userId ? '/espace/inscriptions' : `/manifestations/${reg.event.slug}/inscription?ref=${reg.reference}`,
    })
    await notify({
      userId: reg.userId,
      email: reg.email,
      type: 'badge.available',
      title: `Votre badge est disponible — ${reg.event.title}`,
      body: `Téléchargez votre badge (QR code) et présentez-le à l’accueil le jour de la manifestation. N° ${reg.badgeNumber}.`,
      href: reg.userId ? '/espace/badge' : `/manifestations/${reg.event.slug}/inscription?ref=${reg.reference}`,
      sendEmail: false,
    })
  } else if (out.changed && out.transaction.status !== 'SUCCEEDED') {
    await notify({
      userId: reg.userId,
      email: reg.email,
      type: 'payment.failed',
      title: `Paiement non abouti — ${reg.event.title}`,
      body: `La tentative ${out.transaction.reference} n’a pas abouti (${out.transaction.failureReason ?? 'refus'}). Votre inscription est conservée : vous pouvez réessayer.`,
      href: reg.userId ? '/espace/paiements' : `/manifestations/${reg.event.slug}/inscription?ref=${reg.reference}`,
      sendEmail: false,
    })
  }
  return out
}

/** Signature HMAC du webhook simulé (la « passerelle » et l'API partagent un secret). */
export function webhookSignature(payload: string) {
  return crypto.createHmac('sha256', `${config.jwtSecret}:gateway`).update(payload).digest('hex')
}
