import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { weightedTotal } from '../lib/assignment.js'
import { conflict, forbidden, notFound, unprocessable } from '../lib/errors.js'
import { fullName, num } from '../lib/format.js'
import { route } from '../lib/http.js'
import { log } from '../lib/log.js'
import { notify } from '../lib/notify.js'
import { buildPdf, header } from '../lib/pdf.js'
import { contentDisposition } from '../lib/storage.js'
import { avg, isCommittee, loadSubmission, relationTo, serializeSubmission, STATUS_LABELS, submissionInclude } from './submissions.js'

/** M3 — évaluation, tableau de bord du président, décisions, rapport anonymisé (CO-05 à CO-07). */
export const reviewsRouter = Router()

route(reviewsRouter, { method: 'get', path: '/reviews/mine', tag: 'M3 · Évaluation', summary: 'Soumissions qui me sont assignées (vue anonymisée)', auth: true }, async ({ user }) => {
  const rows = await prisma.submission.findMany({ where: { assignments: { some: { evaluatorId: user.id } } }, include: submissionInclude, orderBy: { number: 'asc' } })
  return rows.map((s) => serializeSubmission(s, 'evaluator', user))
})

const evaluationBody = z.object({
  scores: z.record(z.string(), z.coerce.number().int().min(0).max(5)),
  recommendation: z.enum(['ACCEPTED', 'REJECTED', 'MINOR_REVISION']),
  commentToAuthors: z.string().trim().min(20, 'Commentaire aux auteurs : 20 caractères minimum.').max(5000),
  commentToCommittee: z.string().trim().max(5000).default(''),
})

route(
  reviewsRouter,
  { method: 'post', path: '/assignments/:id/evaluation', tag: 'M3 · Évaluation', summary: 'Envoyer la grille : notes par critère (0 à 5), note globale /20 calculée, commentaire aux auteurs, commentaire confidentiel au comité', auth: true, body: evaluationBody, status: 201 },
  async ({ user, params, body }) => {
    const a = await prisma.assignment.findUnique({ where: { id: params.id }, include: { evaluation: true, submission: { include: { event: { include: { criteria: true } } } } } })
    if (!a || a.evaluatorId !== user.id) throw notFound('Affectation introuvable.')
    if (a.evaluation) throw conflict('Évaluation déjà envoyée.')
    if (['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(a.submission.status)) throw conflict('La décision est déjà prise.')
    const criteria = a.submission.event.criteria
    const missing = criteria.filter((c) => body.scores[c.id] === undefined)
    if (missing.length) throw unprocessable(`Notez tous les critères (manque : ${missing.map((c) => c.label).join(', ')}).`)
    const total = weightedTotal(criteria.map((c) => ({ value: body.scores[c.id], weight: c.weight })))
    await prisma.$transaction(async (tx) => {
      await tx.evaluation.create({
        data: {
          assignmentId: a.id,
          total,
          recommendation: body.recommendation,
          commentToAuthors: body.commentToAuthors,
          commentToCommittee: body.commentToCommittee,
          scores: { create: criteria.map((c) => ({ criterionId: c.id, value: body.scores[c.id] })) },
        },
      })
      await tx.assignment.update({ where: { id: a.id }, data: { status: 'DONE' } })
      await log({ actorId: user.id, action: 'evaluation.submitted', entity: 'submission', entityId: a.submissionId, data: { label: a.label, total } }, tx)
    })
    return serializeSubmission(await loadSubmission(a.submissionId), 'evaluator', user)
  },
)

// ───────── CO-06 : tableau de bord du président ─────────

route(
  reviewsRouter,
  { method: 'get', path: '/events/:id/review-board', tag: 'M3 · Évaluation', summary: 'Tableau de bord du président : avancement, notes, retards, décisions', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id }, include: { committee: true } })
    if (!ev) throw notFound()
    if (!isCommittee(user, ev)) throw forbidden('Réservé au président du comité et à l’organisateur.')
    const subs = await prisma.submission.findMany({ where: { eventId: ev.id }, include: submissionInclude, orderBy: { number: 'asc' } })
    const rows = subs.map((s) => serializeSubmission(s, 'committee', user) as ReturnType<typeof serializeSubmission> & { reviews: Array<{ status: string; late: boolean; evaluator: string; assignmentId: string }> })
    const all = rows.flatMap((r) => r.reviews)
    const byStatus = (st: string) => subs.filter((s) => s.status === st).length
    return {
      event: { id: ev.id, title: ev.title, reviewDeadline: ev.reviewDeadline, reviewersPerSubmission: ev.reviewersPerSubmission, submissionDeadline: ev.submissionDeadline },
      progress: {
        submissions: subs.length,
        reviewsExpected: all.length,
        reviewsDone: all.filter((r) => r.status === 'DONE').length,
        late: all.filter((r) => r.late).length,
        decided: byStatus('ACCEPTED') + byStatus('REJECTED') + byStatus('MINOR_REVISION'),
        accepted: byStatus('ACCEPTED'),
        rejected: byStatus('REJECTED'),
        minorRevision: byStatus('MINOR_REVISION'),
        understaffed: subs.filter((s) => s.assignments.length < ev.reviewersPerSubmission && ['SUBMITTED', 'UNDER_REVIEW'].includes(s.status)).length,
      },
      lateReviews: rows.flatMap((r) => r.reviews.filter((x) => x.late).map((x) => ({ submission: r.number, evaluator: x.evaluator, assignmentId: x.assignmentId }))),
      submissions: rows,
    }
  },
)

route(
  reviewsRouter,
  { method: 'post', path: '/events/:id/remind-late', tag: 'M3 · Évaluation', summary: 'Relancer les évaluateurs en retard (au plus une relance par 24 h et par évaluation)', auth: true },
  async ({ user, params }) => {
    const ev = await prisma.event.findUnique({ where: { id: params.id }, include: { committee: true } })
    if (!ev) throw notFound()
    if (!isCommittee(user, ev)) throw forbidden()
    return { reminded: await remindLate(ev.id, user.id) }
  },
)

/** Relance des évaluations en retard (bouton du président et tâche automatique). */
export async function remindLate(eventId: string | null, actorId: string | null) {
  const now = new Date()
  const late = await prisma.assignment.findMany({
    where: {
      status: 'ASSIGNED',
      dueAt: { lt: now },
      OR: [{ remindedAt: null }, { remindedAt: { lt: new Date(now.getTime() - 24 * 3600_000) } }],
      submission: { ...(eventId ? { eventId } : {}), status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
    },
    include: { evaluator: true, submission: { include: { event: true } } },
  })
  for (const a of late) {
    await notify({ userId: a.evaluatorId, email: a.evaluator.email, subject: `Relance — évaluation ${a.submission.number} en retard`, body: `L’évaluation de la soumission ${a.submission.number} (« ${a.submission.event.title} ») était attendue le ${a.dueAt!.toLocaleDateString('fr-FR')}. Merci de l’envoyer au plus vite.`, link: '/espace/evaluations' })
    await prisma.assignment.update({ where: { id: a.id }, data: { remindedAt: now } })
    await log({ actorId, action: 'evaluation.reminded', entity: 'submission', entityId: a.submissionId, data: { label: a.label } })
  }
  return late.length
}

/** Rappels automatiques (W2.3) : 3 jours avant l'échéance, puis relance quotidienne des retards. */
export async function remindUpcoming() {
  const now = new Date()
  const soon = await prisma.assignment.findMany({
    where: { status: 'ASSIGNED', remindedAt: null, dueAt: { gt: now, lt: new Date(now.getTime() + 3 * 86400_000) } },
    include: { evaluator: true, submission: true },
  })
  for (const a of soon) {
    await notify({ userId: a.evaluatorId, email: a.evaluator.email, subject: `Rappel — évaluation ${a.submission.number}`, body: `Évaluation attendue avant le ${a.dueAt!.toLocaleDateString('fr-FR')}.`, link: '/espace/evaluations' })
    await prisma.assignment.update({ where: { id: a.id }, data: { remindedAt: now } })
  }
  return soon.length + (await remindLate(null, null))
}

// ───────── Décision (W2.4) et rapport anonymisé (CO-07) ─────────

route(
  reviewsRouter,
  {
    method: 'post',
    path: '/submissions/:id/decision',
    tag: 'M3 · Évaluation',
    summary: 'Décision du président : acceptée, refusée ou révision mineure — l’auteur est notifié avec le rapport anonymisé',
    auth: true,
    body: z.object({ decision: z.enum(['ACCEPTED', 'REJECTED', 'MINOR_REVISION']), note: z.string().trim().max(3000).default('') }),
  },
  async ({ user, params, body }) => {
    const s = await loadSubmission(params.id)
    if (relationTo(user, s) !== 'committee') throw forbidden('Réservé au président du comité et à l’organisateur.')
    if (['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(s.status)) throw conflict('La décision est déjà prise.')
    if (!s.assignments.some((a) => a.evaluation)) throw unprocessable('Aucune évaluation reçue : décision impossible.')
    await prisma.submission.update({ where: { id: s.id }, data: { status: body.decision, decisionNote: body.note || null, decidedAt: new Date() } })
    await log({ actorId: user.id, action: `submission.decision.${body.decision.toLowerCase()}`, entity: 'submission', entityId: s.id, data: { note: body.note } })
    await notify({
      userId: s.submitterId,
      email: s.submitter.email,
      subject: `Décision — soumission ${s.number} : ${STATUS_LABELS[body.decision]}`,
      body: `Le comité scientifique a rendu sa décision sur « ${s.title} » : ${STATUS_LABELS[body.decision].toLowerCase()}.${body.note ? `\n\n${body.note}` : ''}\n\nLe rapport d’évaluation anonymisé est disponible dans votre espace.`,
      link: `/espace/soumissions/${s.id}`,
    })
    return serializeSubmission(await loadSubmission(s.id), 'committee', user)
  },
)

type Line = { text: string; bold?: boolean; size?: number; muted?: boolean; gap?: number }

/** Contenu du rapport anonymisé (CO-07) : labels « Évaluateur A/B », jamais de nom ni de commentaire confidentiel. */
export function reportContent(s: Awaited<ReturnType<typeof loadSubmission>>): Line[] {
  const reviews = s.assignments.filter((a) => a.evaluation)
  const lines: Line[] = [
    { text: s.title, bold: true, size: 12 },
    { text: `Thème : ${s.theme.name}`, muted: true, gap: 0.3 },
    { text: `Décision : ${STATUS_LABELS[s.status]}`, bold: true, gap: 0.6 },
  ]
  const average = avg(reviews.map((a) => num(a.evaluation!.total)!))
  if (average !== null) lines.push({ text: `Note moyenne : ${average.toFixed(2)} / 20` })
  if (s.decisionNote) lines.push({ text: s.decisionNote, gap: 0.3 })
  for (const a of reviews) {
    const e = a.evaluation!
    lines.push({ text: `${a.label} — ${num(e.total)!.toFixed(2)} / 20`, bold: true, size: 11, gap: 1 })
    for (const c of s.event.criteria) lines.push({ text: `• ${c.label} (${c.weight} %) : ${e.scores.find((x) => x.criterionId === c.id)?.value ?? '—'} / 5` })
    lines.push({ text: `Commentaire : ${e.commentToAuthors}`, gap: 0.3 })
  }
  lines.push({ text: 'Évaluation en double aveugle : l’identité des évaluateurs n’est pas communiquée.', size: 8, muted: true, gap: 1.5 })
  return lines
}

route(
  reviewsRouter,
  { method: 'get', path: '/submissions/:id/report', tag: 'M3 · Évaluation', summary: 'Rapport d’évaluation anonymisé (PDF) : aucun nom d’évaluateur, aucun commentaire confidentiel', auth: true, produces: 'pdf' },
  async ({ user, params, res }) => {
    const s = await loadSubmission(params.id)
    const rel = relationTo(user, s)
    if (rel !== 'author' && rel !== 'committee') throw forbidden()
    if (!['ACCEPTED', 'REJECTED', 'MINOR_REVISION'].includes(s.status)) throw conflict('Le rapport est disponible après la décision.')
    const content = reportContent(s)
    const pdf = await buildPdf((doc) => {
      header(doc, 'Rapport d’évaluation', `${s.event.title} — soumission ${s.number}`)
      for (const l of content) {
        if (l.gap) doc.moveDown(l.gap)
        doc.font(l.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(l.size ?? 10).fillColor(l.muted ? '#4b5b66' : '#14212b').text(l.text)
      }
    })
    await log({ actorId: user.id, action: 'submission.report.downloaded', entity: 'submission', entityId: s.id })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', contentDisposition(`rapport-evaluation-${s.number}.pdf`))
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(pdf)
  },
)

route(
  reviewsRouter,
  { method: 'get', path: '/committee/events', tag: 'M3 · Évaluation', summary: 'Événements dont je préside le comité ou que j’organise', auth: true },
  async ({ user }) => {
    const rows = await prisma.event.findMany({
      where: { status: 'APPROVED', OR: [{ organizerId: user.id }, { committee: { some: { userId: user.id, role: 'PRESIDENT' } } }, ...(user.profile === 'N4_LAB_DIRECTOR' && user.laboratoryId ? [{ laboratoryId: user.laboratoryId }] : [])] },
      include: { _count: { select: { submissions: true } }, organizer: true },
      orderBy: { startDate: 'asc' },
    })
    return rows.map((e) => ({ id: e.id, title: e.title, slug: e.slug, startDate: e.startDate, organizer: fullName(e.organizer), submissions: e._count.submissions, cfpOpen: e.cfpOpen, submissionDeadline: e.submissionDeadline, reviewDeadline: e.reviewDeadline }))
  },
)
