import nodemailer from 'nodemailer'
import { config } from '../config.js'
import { prisma, type Db } from './prisma.js'

/**
 * Notifications : in-app (table Notification) + e-mail via SMTP configurable (MailHog en local).
 * Repli : si SMTP_HOST n'est pas défini, l'e-mail est journalisé (statut SKIPPED) sans erreur.
 */
const transporter = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null

export const outbox: Array<{ to: string; subject: string; text: string }> = [] // utilisé par les tests

export async function sendMail(to: string, subject: string, text: string): Promise<'SENT' | 'SKIPPED' | 'FAILED'> {
  if (config.isTest) {
    outbox.push({ to, subject, text })
    return 'SKIPPED'
  }
  if (!transporter) {
    console.info(`[e-mail non envoyé — SMTP non configuré] À: ${to} | ${subject}`)
    return 'SKIPPED'
  }
  try {
    await transporter.sendMail({ from: config.smtp.from, to, subject, text })
    return 'SENT'
  } catch (err) {
    console.warn('[e-mail] échec', (err as Error).message)
    return 'FAILED'
  }
}

export interface NotifyInput {
  userId?: string | null
  email?: string | null
  /** Manifestation concernée */
  eventId?: string | null
  type: string
  title: string
  body: string
  href?: string
  sendEmail?: boolean
}

/** Crée la notification in-app et envoie l'e-mail (hors transaction : appeler après commit). */
export async function notify(input: NotifyInput, db: Db = prisma) {
  let email = input.email ?? null
  if (!email && input.userId) {
    email = (await db.user.findUnique({ where: { id: input.userId }, select: { email: true } }))?.email ?? null
  }
  const n = await db.notification.create({
    data: {
      userId: input.userId ?? null,
      email,
      eventId: input.eventId ?? null,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href,
    },
  })
  if (input.sendEmail !== false && email) {
    const link = input.href ? `\n\n${input.href.startsWith('http') ? input.href : config.publicUrl + input.href}` : ''
    const status = await sendMail(email, input.title, `${input.body}${link}\n\n— Plateforme R6 · Manifestations scientifiques`)
    await db.notification.update({ where: { id: n.id }, data: { emailStatus: status } })
  }
  return n
}

export async function notifyMany(inputs: NotifyInput[]) {
  for (const i of inputs) await notify(i)
}
