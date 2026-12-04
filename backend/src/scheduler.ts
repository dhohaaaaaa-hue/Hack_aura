/**
 * Tâches planifiées (toutes les heures) :
 *  - rappels aux évaluateurs dont l'échéance approche (J-3) ;
 *  - délivrance automatique des attestations le lendemain de la clôture d'une manifestation ;
 *  - expiration des tentatives de paiement restées « en attente » plus de 30 minutes.
 */
import { notify } from './common/notify.js'
import { prisma } from './common/prisma.js'
import { issueCertificates } from './modules/registrations.js'
import { settle } from './modules/payments.js'

export async function runScheduledTasks(now = new Date()) {
  const soon = new Date(now.getTime() + 3 * 86400_000)
  const due = await prisma.evaluatorAssignment.findMany({
    where: { status: 'ASSIGNED', remindedAt: null, OR: [{ dueAt: { lte: soon } }, { dueAt: null, submission: { event: { reviewDeadline: { lte: soon } } } }] },
    include: { submission: { include: { event: true } } },
  })
  for (const a of due) {
    const deadline = a.dueAt ?? a.submission.event.reviewDeadline
    if (!deadline) continue
    await notify({
      userId: a.evaluatorId,
      type: 'evaluation.reminder',
      title: `Rappel : évaluation attendue — ${a.submission.number}`,
      body: `L’évaluation de la soumission anonymisée ${a.submission.number} (${a.submission.event.title}) est attendue pour le ${deadline.toISOString().slice(0, 10)}.`,
      href: '/espace/evaluations',
    })
    await prisma.evaluatorAssignment.update({ where: { id: a.id }, data: { remindedAt: now } })
  }

  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1))
  const ended = await prisma.event.findMany({ where: { status: 'APPROVED', endDate: { lte: yesterday } }, select: { id: true } })
  let issued = 0
  for (const e of ended) issued += (await issueCertificates(e.id, null)).issued

  const stale = await prisma.paymentTransaction.findMany({ where: { status: 'PENDING', createdAt: { lt: new Date(now.getTime() - 30 * 60_000) } } })
  for (const t of stale) await settle(t.reference, 'TIMEOUT', 'Délai dépassé : la passerelle n’a pas confirmé la transaction.')

  return { reminders: due.length, certificates: issued, expiredPayments: stale.length }
}

export function startScheduler() {
  const tick = () => runScheduledTasks().catch((e) => console.error('[planificateur]', e))
  setTimeout(tick, 10_000)
  return setInterval(tick, 3600_000)
}
