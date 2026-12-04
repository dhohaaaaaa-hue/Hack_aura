import { config } from '../config.js'
import { prisma, type Db } from '../db.js'

/**
 * Notifications (CDC § 6) : en application + e-mail. Sans serveur SMTP, l'e-mail est écrit
 * dans la console de l'API ; la notification reste lisible dans l'espace de l'utilisateur.
 */
export async function notify(n: { userId?: string | null; email: string; subject: string; body: string; link?: string }, db: Db = prisma) {
  const row = await db.notification.create({ data: { userId: n.userId ?? null, email: n.email, subject: n.subject, body: n.body, link: n.link } })
  if (!config.isTest) console.log(`[e-mail] à ${n.email} — ${n.subject}`)
  return row
}
